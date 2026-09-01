import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { Tx } from "../db/tenant-context.js";
import { agendamentos, conversas, leads } from "../db/schema.js";

export interface Tendencia {
  direction: "up" | "down";
  delta: number;
}

export interface SummaryMetricDTO {
  icon: "conversas" | "agendamentos" | "leads" | "conversao";
  label: string;
  value: number;
  format: "count" | "percent";
  trend: Tendencia;
}

export interface FunnelStageDTO {
  stage: string;
  value: number;
}

export interface AgendamentosDiaDTO {
  dia: string;
  quantidade: number;
}

export interface DashboardData {
  metricas: SummaryMetricDTO[];
  funil: FunnelStageDTO[];
  agendamentosSemana: AgendamentosDiaDTO[];
}

function calcularTendencia(atual: number, anterior: number): Tendencia {
  if (anterior === 0) {
    return { direction: atual > 0 ? "up" : "down", delta: atual > 0 ? 100 : 0 };
  }
  const deltaPercentual = Math.round(((atual - anterior) / anterior) * 100);
  return { direction: deltaPercentual >= 0 ? "up" : "down", delta: Math.abs(deltaPercentual) };
}

async function contarConversasAtivas(
  tx: Tx,
  clinicaId: string,
  desde: Date,
  ate: Date,
): Promise<number> {
  const [{ total }] = await tx
    .select({ total: sql<number>`count(distinct ${conversas.leadId})` })
    .from(conversas)
    .where(
      and(
        eq(conversas.clinicaId, clinicaId),
        gte(conversas.createdAt, desde),
        lt(conversas.createdAt, ate),
      ),
    );
  return Number(total);
}

async function contarAgendamentosNoDia(tx: Tx, clinicaId: string, dia: Date): Promise<number> {
  const inicioDia = new Date(dia);
  inicioDia.setHours(0, 0, 0, 0);
  const fimDia = new Date(inicioDia);
  fimDia.setDate(fimDia.getDate() + 1);

  const [{ total }] = await tx
    .select({ total: sql<number>`count(*)` })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        gte(agendamentos.dataHora, inicioDia),
        lt(agendamentos.dataHora, fimDia),
      ),
    );
  return Number(total);
}

async function contarNovosLeads(
  tx: Tx,
  clinicaId: string,
  desde: Date,
  ate: Date,
): Promise<number> {
  const [{ total }] = await tx
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), gte(leads.createdAt, desde), lt(leads.createdAt, ate)));
  return Number(total);
}

async function calcularTaxaConversao(
  tx: Tx,
  clinicaId: string,
  desde: Date,
  ate: Date,
): Promise<number> {
  const [{ total }] = await tx
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), gte(leads.createdAt, desde), lt(leads.createdAt, ate)));

  const [{ convertidos }] = await tx
    .select({ convertidos: sql<number>`count(*)` })
    .from(leads)
    .where(
      and(
        eq(leads.clinicaId, clinicaId),
        eq(leads.status, "convertido"),
        gte(leads.createdAt, desde),
        lt(leads.createdAt, ate),
      ),
    );

  if (Number(total) === 0) return 0;
  return Math.round((Number(convertidos) / Number(total)) * 100);
}

async function montarFunil(tx: Tx, clinicaId: string): Promise<FunnelStageDTO[]> {
  const [{ totalLeads }] = await tx
    .select({ totalLeads: sql<number>`count(*)` })
    .from(leads)
    .where(eq(leads.clinicaId, clinicaId));

  const [{ qualificados }] = await tx
    .select({ qualificados: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), sql`${leads.status} IN ('qualificado', 'convertido')`));

  const [{ agendados }] = await tx
    .select({ agendados: sql<number>`count(distinct ${agendamentos.leadId})` })
    .from(agendamentos)
    .where(eq(agendamentos.clinicaId, clinicaId));

  const [{ atendidos }] = await tx
    .select({ atendidos: sql<number>`count(distinct ${agendamentos.leadId})` })
    .from(agendamentos)
    .where(and(eq(agendamentos.clinicaId, clinicaId), eq(agendamentos.status, "concluido")));

  return [
    { stage: "Novo", value: Number(totalLeads) },
    { stage: "Qualificado", value: Number(qualificados) },
    { stage: "Agendado", value: Number(agendados) },
    { stage: "Atendido", value: Number(atendidos) },
  ];
}

async function montarAgendamentosSemana(tx: Tx, clinicaId: string): Promise<AgendamentosDiaDTO[]> {
  const hoje = new Date();
  const diaSemana = hoje.getDay();
  const deslocamentoSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
  const segunda = new Date(hoje);
  segunda.setDate(segunda.getDate() + deslocamentoSegunda);
  segunda.setHours(0, 0, 0, 0);

  const domingoSeguinte = new Date(segunda);
  domingoSeguinte.setDate(domingoSeguinte.getDate() + 7);

  const linhas = await tx
    .select({ dataHora: agendamentos.dataHora })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        gte(agendamentos.dataHora, segunda),
        lt(agendamentos.dataHora, domingoSeguinte),
      ),
    );

  const LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const contagemPorDia = new Array(7).fill(0) as number[];

  for (const linha of linhas) {
    const diffDias = Math.floor((linha.dataHora.getTime() - segunda.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDias >= 0 && diffDias < 7) {
      contagemPorDia[diffDias] += 1;
    }
  }

  return LABELS.map((dia, indice) => ({ dia, quantidade: contagemPorDia[indice] }));
}

export async function getDashboardData(tx: Tx, clinicaId: string): Promise<DashboardData> {
  const agora = new Date();
  const h24Atras = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  const h48Atras = new Date(agora.getTime() - 48 * 60 * 60 * 1000);
  const ontem = new Date(agora);
  ontem.setDate(ontem.getDate() - 1);
  const seteDiasAtras = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000);
  const quatorzeDiasAtras = new Date(agora.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [
    conversasAtuais,
    conversasAnteriores,
    agendamentosHoje,
    agendamentosOntem,
    leadsAtuais,
    leadsAnteriores,
    taxaAtual,
    taxaAnterior,
    funil,
    agendamentosSemana,
  ] = await Promise.all([
    contarConversasAtivas(tx, clinicaId, h24Atras, agora),
    contarConversasAtivas(tx, clinicaId, h48Atras, h24Atras),
    contarAgendamentosNoDia(tx, clinicaId, agora),
    contarAgendamentosNoDia(tx, clinicaId, ontem),
    contarNovosLeads(tx, clinicaId, h24Atras, agora),
    contarNovosLeads(tx, clinicaId, h48Atras, h24Atras),
    calcularTaxaConversao(tx, clinicaId, seteDiasAtras, agora),
    calcularTaxaConversao(tx, clinicaId, quatorzeDiasAtras, seteDiasAtras),
    montarFunil(tx, clinicaId),
    montarAgendamentosSemana(tx, clinicaId),
  ]);

  const metricas: SummaryMetricDTO[] = [
    {
      icon: "conversas",
      label: "Conversas ativas",
      value: conversasAtuais,
      format: "count",
      trend: calcularTendencia(conversasAtuais, conversasAnteriores),
    },
    {
      icon: "agendamentos",
      label: "Agendamentos do dia",
      value: agendamentosHoje,
      format: "count",
      trend: calcularTendencia(agendamentosHoje, agendamentosOntem),
    },
    {
      icon: "leads",
      label: "Novos leads",
      value: leadsAtuais,
      format: "count",
      trend: calcularTendencia(leadsAtuais, leadsAnteriores),
    },
    {
      icon: "conversao",
      label: "Taxa de conversão",
      value: taxaAtual,
      format: "percent",
      trend: calcularTendencia(taxaAtual, taxaAnterior),
    },
  ];

  return { metricas, funil, agendamentosSemana };
}
