import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import { clinicas, conversas, leads, profissionais } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { enviarMensagemWhatsapp } from "./whatsapp.js";
import { FERRAMENTAS, executarFerramenta, type ContextoFerramenta } from "./agente-ferramentas.js";

const MODELO_ANTHROPIC = "claude-sonnet-5";
const MAX_CHAMADAS_FERRAMENTA = 5;
const MAX_MENSAGENS_HISTORICO = 20;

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

  return mensagens.reverse().map((m) => ({
    role: m.papel === "assistant" ? "assistant" : "user",
    content: m.conteudo,
  }));
}

export async function processarMensagemAgente(
  clinicaId: string,
  leadId: string,
  telefone: string,
): Promise<void> {
  try {
    const lead = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .select({ status: leads.status })
        .from(leads)
        .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
      return linha ?? null;
    });

    if (!lead || lead.status === "aguardando_humano") return;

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

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const systemPrompt = montarSystemPrompt(contexto.clinica, contexto.profissionaisAtivos);
    const contextoFerramenta: ContextoFerramenta = {
      clinicaId,
      leadId,
      duracaoMinutos: contexto.clinica.duracaoPadraoMinutos,
      antecedenciaMinimaHoras: contexto.clinica.antecedenciaMinimaHoras,
    };

    const mensagens: Anthropic.MessageParam[] = [...contexto.historico];
    let textoFinal: string | null = null;

    for (let chamada = 0; chamada < MAX_CHAMADAS_FERRAMENTA; chamada++) {
      const resposta = await anthropic.messages.create({
        model: MODELO_ANTHROPIC,
        max_tokens: 1024,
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

      mensagens.push({
        role: "assistant",
        content: resposta.content.map((bloco) =>
          bloco.type === "text"
            ? { type: "text" as const, text: bloco.text }
            : { type: "tool_use" as const, id: bloco.id, name: bloco.name, input: bloco.input },
        ),
      });

      const resultadosFerramentas: Anthropic.ToolResultBlockParam[] = [];

      for (const bloco of blocosFerramenta) {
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
  }
}
