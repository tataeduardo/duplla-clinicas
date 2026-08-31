import { getConversasMock, type Conversa } from "./conversas";

export type SummaryMetricIcon = "conversas" | "agendamentos" | "leads" | "conversao";

export interface SummaryMetric {
  icon: SummaryMetricIcon;
  label: string;
  value: number;
  format: "count" | "percent";
  trend: {
    direction: "up" | "down";
    delta: number;
  };
}

export const SUMMARY_METRICS: SummaryMetric[] = [
  {
    icon: "conversas",
    label: "Conversas ativas",
    value: 18,
    format: "count",
    trend: { direction: "up", delta: 12 },
  },
  {
    icon: "agendamentos",
    label: "Agendamentos do dia",
    value: 7,
    format: "count",
    trend: { direction: "up", delta: 3 },
  },
  {
    icon: "leads",
    label: "Novos leads",
    value: 24,
    format: "count",
    trend: { direction: "up", delta: 18 },
  },
  {
    icon: "conversao",
    label: "Taxa de conversão",
    value: 32,
    format: "percent",
    trend: { direction: "down", delta: 2 },
  },
];

export function getSummaryMetric(icon: SummaryMetricIcon): SummaryMetric {
  const metric = SUMMARY_METRICS.find((item) => item.icon === icon);
  if (!metric) {
    throw new Error(`Métrica não encontrada: ${icon}`);
  }
  return metric;
}

export interface FunnelStage {
  stage: string;
  value: number;
}

export const SALES_FUNNEL: FunnelStage[] = [
  { stage: "Novo", value: 120 },
  { stage: "Qualificado", value: 76 },
  { stage: "Agendado", value: 41 },
  { stage: "Atendido", value: 28 },
];

export interface AgendamentosDia {
  dia: string;
  quantidade: number;
}

export const AGENDAMENTOS_SEMANA: AgendamentosDia[] = [
  { dia: "Seg", quantidade: 5 },
  { dia: "Ter", quantidade: 8 },
  { dia: "Qua", quantidade: 6 },
  { dia: "Qui", quantidade: 9 },
  { dia: "Sex", quantidade: 7 },
  { dia: "Sáb", quantidade: 4 },
  { dia: "Dom", quantidade: 1 },
];

export function getConversasDestaqueDashboard(limite = 4): Conversa[] {
  const conversas = getConversasMock();
  const statusPeso: Record<Conversa["status"], number> = {
    pausado: 0,
    respondendo: 1,
    aguardando: 2,
  };

  return [...conversas]
    .sort((a, b) => {
      const pesoA = statusPeso[a.status];
      const pesoB = statusPeso[b.status];
      if (pesoA !== pesoB) return pesoA - pesoB;

      const ultimaA = a.mensagens[a.mensagens.length - 1]?.enviadaEm ?? "";
      const ultimaB = b.mensagens[b.mensagens.length - 1]?.enviadaEm ?? "";
      return ultimaB.localeCompare(ultimaA);
    })
    .slice(0, limite);
}
