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

  const dados = (await resposta.json()) as DashboardData;

  const iconesEsperados: SummaryMetricIcon[] = ["conversas", "agendamentos", "leads", "conversao"];
  const iconesRecebidos = new Set(dados.metricas?.map((item) => item.icon) ?? []);
  const formatoValido =
    Array.isArray(dados.metricas) &&
    Array.isArray(dados.funil) &&
    Array.isArray(dados.agendamentosSemana) &&
    iconesEsperados.every((icone) => iconesRecebidos.has(icone));

  if (!formatoValido) {
    throw new Error("Resposta do dashboard com formato inesperado");
  }

  return dados;
}

export function getMetric(metricas: SummaryMetric[], icon: SummaryMetricIcon): SummaryMetric {
  const metrica = metricas.find((item) => item.icon === icon);
  if (!metrica) {
    throw new Error(`Métrica não encontrada: ${icon}`);
  }
  return metrica;
}
