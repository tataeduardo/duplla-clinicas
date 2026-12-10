import type Anthropic from "@anthropic-ai/sdk";
import { and, eq, gte, lt, ne } from "drizzle-orm";
import { agendamentos, conversas, leads, profissionais, profissionalDisponibilidade } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import {
  contarAgendamentosFuturos,
  LIMITE_AGENDAMENTOS_FUTUROS_POR_LEAD,
  validarAntecedenciaMinima,
  verificarConflito,
  verificarDisponibilidade,
} from "../routes/agendamentos.js";

export const FERRAMENTAS: Anthropic.Tool[] = [
  {
    name: "consultar_disponibilidade",
    description: "Lista os horários livres de um profissional em uma data específica.",
    input_schema: {
      type: "object",
      properties: {
        profissionalId: { type: "string", description: "ID do profissional" },
        data: { type: "string", description: "Data no formato YYYY-MM-DD" },
      },
      required: ["profissionalId", "data"],
    },
  },
  {
    name: "criar_agendamento",
    description: "Cria um agendamento novo para o paciente desta conversa.",
    input_schema: {
      type: "object",
      properties: {
        profissionalId: { type: "string", description: "ID do profissional" },
        dataHora: { type: "string", description: "Data e hora no formato ISO 8601" },
        observacoes: { type: "string", description: "Observações opcionais" },
      },
      required: ["profissionalId", "dataHora"],
    },
  },
  {
    name: "escalar_para_humano",
    description:
      "Marca a conversa para atendimento humano quando o agente não consegue ajudar ou a situação exige atenção humana.",
    input_schema: {
      type: "object",
      properties: {
        motivo: { type: "string", description: "Motivo da escalada" },
      },
      required: ["motivo"],
    },
  },
];

export interface ContextoFerramenta {
  clinicaId: string;
  leadId: string;
  duracaoMinutos: number;
  antecedenciaMinimaHoras: number;
}

async function consultarDisponibilidade(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  data: string,
  duracaoMinutos: number,
): Promise<string[]> {
  const dataBase = new Date(`${data}T00:00:00`);
  if (Number.isNaN(dataBase.getTime())) return [];

  const diaSemana = dataBase.getDay();

  const blocos = await tx
    .select({
      horaInicio: profissionalDisponibilidade.horaInicio,
      horaFim: profissionalDisponibilidade.horaFim,
    })
    .from(profissionalDisponibilidade)
    .where(
      and(
        eq(profissionalDisponibilidade.clinicaId, clinicaId),
        eq(profissionalDisponibilidade.profissionalId, profissionalId),
        eq(profissionalDisponibilidade.diaSemana, diaSemana),
      ),
    );

  if (blocos.length === 0) return [];

  const inicioDia = new Date(dataBase);
  const fimDia = new Date(dataBase);
  fimDia.setDate(fimDia.getDate() + 1);

  const agendamentosDoDia = await tx
    .select({ dataHora: agendamentos.dataHora })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        eq(agendamentos.profissionalId, profissionalId),
        ne(agendamentos.status, "cancelado"),
        gte(agendamentos.dataHora, inicioDia),
        lt(agendamentos.dataHora, fimDia),
      ),
    );

  const duracaoMs = duracaoMinutos * 60 * 1000;
  const conflitaComExistente = (horarioCandidato: Date): boolean =>
    agendamentosDoDia.some(
      (a) => Math.abs(a.dataHora.getTime() - horarioCandidato.getTime()) < duracaoMs,
    );

  const horariosLivres: string[] = [];

  for (const bloco of blocos) {
    const [horaIni, minIni] = bloco.horaInicio.slice(0, 5).split(":").map(Number);
    const [horaFim, minFim] = bloco.horaFim.slice(0, 5).split(":").map(Number);

    const inicioBloco = new Date(dataBase);
    inicioBloco.setHours(horaIni, minIni, 0, 0);
    const fimBloco = new Date(dataBase);
    fimBloco.setHours(horaFim, minFim, 0, 0);

    let cursor = new Date(inicioBloco);
    while (cursor.getTime() + duracaoMs <= fimBloco.getTime()) {
      if (cursor.getTime() > Date.now() && !conflitaComExistente(cursor)) {
        horariosLivres.push(cursor.toISOString());
      }
      cursor = new Date(cursor.getTime() + duracaoMs);
    }
  }

  return horariosLivres;
}

async function criarAgendamentoViaAgente(
  tx: Tx,
  clinicaId: string,
  leadId: string,
  profissionalId: string,
  dataHora: Date,
  observacoes: string | undefined,
  duracaoMinutos: number,
  antecedenciaMinimaHoras: number,
): Promise<{ sucesso: true; id: string } | { sucesso: false; mensagem: string }> {
  if (dataHora.getTime() <= Date.now()) {
    return { sucesso: false, mensagem: "Não é possível criar um agendamento no passado" };
  }

  const antecedencia = validarAntecedenciaMinima(dataHora, antecedenciaMinimaHoras);
  if (!antecedencia.valido) {
    return { sucesso: false, mensagem: antecedencia.mensagem };
  }

  const totalFuturos = await contarAgendamentosFuturos(tx, clinicaId, leadId);
  if (totalFuturos >= LIMITE_AGENDAMENTOS_FUTUROS_POR_LEAD) {
    return {
      sucesso: false,
      mensagem: `O paciente já tem ${totalFuturos} agendamento(s) futuro(s) marcado(s) (limite: ${LIMITE_AGENDAMENTOS_FUTUROS_POR_LEAD}). Para marcar outro, é preciso cancelar algum existente entrando em contato direto com a clínica.`,
    };
  }

  const [profissional] = await tx
    .select({ id: profissionais.id })
    .from(profissionais)
    .where(
      and(
        eq(profissionais.id, profissionalId),
        eq(profissionais.clinicaId, clinicaId),
        eq(profissionais.ativo, true),
      ),
    );

  if (!profissional) {
    return { sucesso: false, mensagem: "Profissional não encontrado" };
  }

  const temConflito = await verificarConflito(tx, clinicaId, profissionalId, dataHora, duracaoMinutos);
  if (temConflito) {
    return { sucesso: false, mensagem: "Profissional já tem agendamento nesse horário" };
  }

  const disponivel = await verificarDisponibilidade(tx, clinicaId, profissionalId, dataHora, duracaoMinutos);
  if (!disponivel) {
    return { sucesso: false, mensagem: "Fora do horário de atendimento do profissional" };
  }

  const [criado] = await tx
    .insert(agendamentos)
    .values({
      clinicaId,
      leadId,
      profissionalId,
      dataHora,
      observacoes: observacoes ?? null,
      status: "confirmado",
      origem: "agente_ia",
    })
    .returning({ id: agendamentos.id });

  return { sucesso: true, id: criado.id };
}

async function escalarParaHumano(
  tx: Tx,
  clinicaId: string,
  leadId: string,
  motivo: string,
): Promise<void> {
  await tx
    .update(leads)
    .set({ agentePausado: true })
    .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));

  await tx.insert(conversas).values({
    clinicaId,
    leadId,
    papel: "assistant",
    conteudo: `[Sistema] Conversa escalada para atendimento humano. Motivo: ${motivo}`,
  });
}

export async function executarFerramenta(
  tx: Tx,
  nome: string,
  input: unknown,
  contexto: ContextoFerramenta,
): Promise<unknown> {
  const entrada = (input ?? {}) as Record<string, unknown>;

  switch (nome) {
    case "consultar_disponibilidade": {
      const profissionalId = String(entrada.profissionalId ?? "");
      const data = String(entrada.data ?? "");
      const horarios = await consultarDisponibilidade(
        tx,
        contexto.clinicaId,
        profissionalId,
        data,
        contexto.duracaoMinutos,
      );
      return { horariosLivres: horarios };
    }

    case "criar_agendamento": {
      const profissionalId = String(entrada.profissionalId ?? "");
      const dataHora = new Date(String(entrada.dataHora ?? ""));
      if (Number.isNaN(dataHora.getTime())) {
        return { sucesso: false, mensagem: "Data/hora inválida" };
      }
      const observacoes = typeof entrada.observacoes === "string" ? entrada.observacoes : undefined;

      return criarAgendamentoViaAgente(
        tx,
        contexto.clinicaId,
        contexto.leadId,
        profissionalId,
        dataHora,
        observacoes,
        contexto.duracaoMinutos,
        contexto.antecedenciaMinimaHoras,
      );
    }

    case "escalar_para_humano": {
      const motivo = typeof entrada.motivo === "string" ? entrada.motivo : "não informado";
      await escalarParaHumano(tx, contexto.clinicaId, contexto.leadId, motivo);
      return { sucesso: true };
    }

    default:
      return { sucesso: false, mensagem: `Ferramenta desconhecida: ${nome}` };
  }
}
