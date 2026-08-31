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

export interface FunnelStage {
  stage: string;
  value: number;
}

export interface AgendamentosDia {
  dia: string;
  quantidade: number;
}

export interface DashboardData {
  metricas: SummaryMetric[];
  funil: FunnelStage[];
  agendamentosSemana: AgendamentosDia[];
}

export class SessaoExpiradaError extends Error {}

export async function fetchDashboardData(): Promise<DashboardData> {
  const resposta = await fetch("/api/painel/dashboard");

  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os dados do dashboard");
  }

  return resposta.json();
}

export function getMetric(metricas: SummaryMetric[], icon: SummaryMetricIcon): SummaryMetric {
  const metrica = metricas.find((item) => item.icon === icon);
  if (!metrica) {
    throw new Error(`Métrica não encontrada: ${icon}`);
  }
  return metrica;
}
