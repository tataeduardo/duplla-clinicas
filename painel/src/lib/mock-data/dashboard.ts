export interface SummaryMetric {
  label: string;
  value: string;
  trend: {
    direction: "up" | "down";
    value: string;
  };
}

export const SUMMARY_METRICS: SummaryMetric[] = [
  {
    label: "Conversas ativas",
    value: "18",
    trend: { direction: "up", value: "+12%" },
  },
  {
    label: "Agendamentos do dia",
    value: "7",
    trend: { direction: "up", value: "+3%" },
  },
  {
    label: "Novos leads",
    value: "24",
    trend: { direction: "up", value: "+18%" },
  },
  {
    label: "Taxa de conversão",
    value: "32%",
    trend: { direction: "down", value: "-2%" },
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
