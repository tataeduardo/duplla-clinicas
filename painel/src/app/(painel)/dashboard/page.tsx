import { AgendamentosSemanaCard } from "@/components/dashboard/agendamentos-semana-card";
import { ConversasDestaqueCard } from "@/components/dashboard/conversas-destaque-card";
import { MetricPill } from "@/components/dashboard/metric-pill";
import { SalesFunnel } from "@/components/dashboard/sales-funnel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SALES_FUNNEL, SUMMARY_METRICS, getSummaryMetric } from "@/lib/mock-data/dashboard";

export default function DashboardPage() {
  const conversasMetric = getSummaryMetric("conversas");
  const agendamentosMetric = getSummaryMetric("agendamentos");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral do <span className="font-marker text-brand-magenta">atendimento</span> da
          sua clínica
        </p>
      </div>

      <div className="rounded-xl border bg-dashboard-background p-5 sm:p-8">
        <div className="grid grid-cols-2 divide-y divide-border rounded-lg border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {SUMMARY_METRICS.map((metric) => (
            <MetricPill key={metric.label} metric={metric} />
          ))}
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <ConversasDestaqueCard metric={conversasMetric} />
          <AgendamentosSemanaCard metric={agendamentosMetric} />
        </div>

        <Card className="mt-10">
          <CardHeader>
            <CardTitle>Funil de vendas</CardTitle>
          </CardHeader>
          <CardContent>
            <SalesFunnel data={SALES_FUNNEL} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
