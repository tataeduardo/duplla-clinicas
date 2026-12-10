import type Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import { clinicas, conversas, leads, profissionais } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { anthropic } from "../agent/anthropic.js";
import { enviarMensagemWhatsapp } from "./whatsapp.js";
import { FERRAMENTAS, executarFerramenta, type ContextoFerramenta } from "./agente-ferramentas.js";
import { permitir } from "./rate-limiter.js";

const MODELO_ANTHROPIC = "claude-sonnet-5";
const MAX_CHAMADAS_FERRAMENTA = 5;
const MAX_MENSAGENS_HISTORICO = 20;
const JANELA_RATE_LIMIT_MS = 60_000;
const LIMITE_MENSAGENS_POR_LEAD = 15;
const LIMITE_MENSAGENS_POR_CLINICA = 120;

interface ConfigClinicaAgente {
  promptCustomizado: string | null;
  horarioFuncionamento: unknown;
  servicosPrestados: string[] | null;
  duracaoPadraoMinutos: number;
  antecedenciaMinimaHoras: number;
}

interface ProfissionalContexto {
  id: string;
  nome: string;
  especialidade: string;
}

function montarSystemPrompt(
  clinica: ConfigClinicaAgente,
  profissionaisAtivos: ProfissionalContexto[],
): string {
  const listaProfissionais = profissionaisAtivos
    .map((p) => `- ${p.nome} (id: ${p.id}, especialidade: ${p.especialidade})`)
    .join("\n");

  const servicos = clinica.servicosPrestados?.length
    ? clinica.servicosPrestados.join(", ")
    : "não informado";

  return `Você é o agente de atendimento via WhatsApp desta clínica.

${clinica.promptCustomizado ?? "Seja educado, claro e objetivo."}

Data e hora atual: ${new Date().toISOString()}
Atenção: todos os horários desta conversa (data/hora atual, horários livres) estão no formato ISO 8601 em UTC. O fuso horário local da clínica é America/Sao_Paulo (UTC-3). Ao comunicar qualquer horário ao paciente, converta para o horário local de Brasília antes de responder.

Horário de funcionamento: ${JSON.stringify(clinica.horarioFuncionamento ?? "não informado")}
Serviços prestados: ${servicos}
Duração padrão de cada consulta: ${clinica.duracaoPadraoMinutos} minutos

Profissionais disponíveis:
${listaProfissionais || "nenhum profissional cadastrado"}

Regras importantes:
- Nunca invente um serviço ou preço que não esteja na lista de serviços prestados.
- Nunca ofereça um horário sem antes confirmar que está livre usando a ferramenta consultar_disponibilidade.
- Se não souber responder algo, ou a situação exigir atenção humana (reclamação, urgência, pedido fora do escopo), use a ferramenta escalar_para_humano e avise o paciente que vai verificar e retornar.
- Você só pode criar agendamentos novos. Não é possível cancelar ou remarcar pelo WhatsApp ainda — para isso, oriente o paciente a entrar em contato diretamente com a clínica.`;
}

function normalizarHistorico(
  mensagens: { papel: string; conteudo: string }[],
): Anthropic.MessageParam[] {
  const normalizado: Anthropic.MessageParam[] = [];

  for (const m of mensagens) {
    const role: "user" | "assistant" = m.papel === "assistant" ? "assistant" : "user";
    const ultimo = normalizado[normalizado.length - 1];

    if (ultimo && ultimo.role === role && typeof ultimo.content === "string") {
      ultimo.content = `${ultimo.content}\n${m.conteudo}`;
    } else {
      normalizado.push({ role, content: m.conteudo });
    }
  }

  // a API exige que a primeira mensagem seja sempre do papel "user"
  while (normalizado.length > 0 && normalizado[0].role === "assistant") {
    normalizado.shift();
  }

  return normalizado;
}

async function buscarHistorico(
  tx: Tx,
  clinicaId: string,
  leadId: string,
): Promise<Anthropic.MessageParam[]> {
  const mensagens = await tx
    .select({ papel: conversas.papel, conteudo: conversas.conteudo })
    .from(conversas)
    .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId)))
    .orderBy(desc(conversas.createdAt))
    .limit(MAX_MENSAGENS_HISTORICO);

  return normalizarHistorico(mensagens.reverse());
}

const filaPorLead = new Map<string, Promise<unknown>>();

function enfileirarPorLead<T>(leadId: string, tarefa: () => Promise<T>): Promise<T> {
  const anterior = filaPorLead.get(leadId) ?? Promise.resolve();
  const proxima = anterior.then(tarefa, tarefa);
  filaPorLead.set(
    leadId,
    proxima.catch(() => undefined),
  );
  return proxima;
}

export function processarMensagemAgente(
  clinicaId: string,
  leadId: string,
  telefone: string,
): Promise<void> {
  return enfileirarPorLead(leadId, () => processarMensagemAgenteInterno(clinicaId, leadId, telefone));
}

async function processarMensagemAgenteInterno(
  clinicaId: string,
  leadId: string,
  telefone: string,
): Promise<void> {
  try {
    const lead = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .select({ agentePausado: leads.agentePausado })
        .from(leads)
        .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
      return linha ?? null;
    });

    if (!lead || lead.agentePausado) return;

    const dentroDoLimiteLead = permitir(
      `lead:${leadId}`,
      LIMITE_MENSAGENS_POR_LEAD,
      JANELA_RATE_LIMIT_MS,
    );
    const dentroDoLimiteClinica = permitir(
      `clinica:${clinicaId}`,
      LIMITE_MENSAGENS_POR_CLINICA,
      JANELA_RATE_LIMIT_MS,
    );

    if (!dentroDoLimiteLead || !dentroDoLimiteClinica) {
      console.warn(
        `limite de mensagens do agente atingido (lead=${leadId}, clinica=${clinicaId}); mensagem ignorada`,
      );
      return;
    }

    const contexto = await withClinicaContext(clinicaId, async (tx) => {
      const [clinicaLinha] = await tx
        .select({
          promptCustomizado: clinicas.promptCustomizado,
          horarioFuncionamento: clinicas.horarioFuncionamento,
          servicosPrestados: clinicas.servicosPrestados,
          duracaoPadraoMinutos: clinicas.duracaoPadraoMinutos,
          antecedenciaMinimaHoras: clinicas.antecedenciaMinimaHoras,
        })
        .from(clinicas)
        .where(eq(clinicas.id, clinicaId));

      const listaProfissionais = await tx
        .select({
          id: profissionais.id,
          nome: profissionais.nome,
          especialidade: profissionais.especialidade,
        })
        .from(profissionais)
        .where(and(eq(profissionais.clinicaId, clinicaId), eq(profissionais.ativo, true)))
        .orderBy(asc(profissionais.nome));

      const historicoMensagens = await buscarHistorico(tx, clinicaId, leadId);

      return {
        clinica: clinicaLinha ?? null,
        profissionaisAtivos: listaProfissionais,
        historico: historicoMensagens,
      };
    });

    if (!contexto.clinica) return;

    const systemPrompt = montarSystemPrompt(contexto.clinica, contexto.profissionaisAtivos);
    const contextoFerramenta: ContextoFerramenta = {
      clinicaId,
      leadId,
      duracaoMinutos: contexto.clinica.duracaoPadraoMinutos,
      antecedenciaMinimaHoras: contexto.clinica.antecedenciaMinimaHoras,
    };

    const mensagens: Anthropic.MessageParam[] = [...contexto.historico];
    let textoFinal: string | null = null;
    let jaEscalado = false;

    for (let chamada = 0; chamada < MAX_CHAMADAS_FERRAMENTA; chamada++) {
      const resposta = await anthropic.messages.create({
        model: MODELO_ANTHROPIC,
        max_tokens: 4096,
        system: systemPrompt,
        tools: FERRAMENTAS,
        messages: mensagens,
      });

      const blocosTexto = resposta.content.filter(
        (b): b is Anthropic.TextBlock => b.type === "text",
      );
      const blocosFerramenta = resposta.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
      );

      if (blocosFerramenta.length === 0) {
        textoFinal = blocosTexto.map((b) => b.text).join("\n").trim() || null;
        break;
      }

      // repassa resposta.content direto (sem reconstruir manualmente bloco a bloco), preservando
      // qualquer tipo de bloco devolvido pela API (ex.: blocos de "pensamento") que uma reconstrução
      // manual poderia transformar incorretamente num tool_use com campos undefined
      mensagens.push({ role: "assistant", content: resposta.content });

      const resultadosFerramentas: Anthropic.ToolResultBlockParam[] = [];

      for (const bloco of blocosFerramenta) {
        if (bloco.name === "escalar_para_humano") {
          jaEscalado = true;
        }

        const resultado = await withClinicaContext(clinicaId, (tx) =>
          executarFerramenta(tx, bloco.name, bloco.input, contextoFerramenta),
        );

        resultadosFerramentas.push({
          type: "tool_result",
          tool_use_id: bloco.id,
          content: JSON.stringify(resultado),
        });
      }

      mensagens.push({ role: "user", content: resultadosFerramentas });

      if (jaEscalado) {
        textoFinal =
          blocosTexto.map((b) => b.text).join("\n").trim() ||
          "Vou verificar isso com nossa equipe e te retorno em breve.";
        break;
      }
    }

    if (!textoFinal) {
      textoFinal =
        "Desculpe, não consegui finalizar sua solicitação agora. Nossa equipe vai te retornar em breve.";
      await withClinicaContext(clinicaId, (tx) =>
        executarFerramenta(tx, "escalar_para_humano", { motivo: "limite de tentativas atingido" }, contextoFerramenta),
      );
    }

    await enviarMensagemWhatsapp(clinicaId, telefone, textoFinal);
  } catch (err) {
    console.error("erro ao processar mensagem do agente:", err);
    await withClinicaContext(clinicaId, (tx) =>
      executarFerramenta(
        tx,
        "escalar_para_humano",
        { motivo: "erro inesperado no processamento" },
        { clinicaId, leadId, duracaoMinutos: 30, antecedenciaMinimaHoras: 0 },
      ),
    ).catch(() => {
      // já estamos no tratamento de erro mais externo; se isso também falhar, não há mais nada a fazer
    });

    await enviarMensagemWhatsapp(
      clinicaId,
      telefone,
      "Desculpe, tivemos um problema técnico. Nossa equipe vai entrar em contato em breve.",
    ).catch(() => {
      // melhor esforço - se nem isso funcionar, não há mais nada a fazer aqui
    });
  }
}
