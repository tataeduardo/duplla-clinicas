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
