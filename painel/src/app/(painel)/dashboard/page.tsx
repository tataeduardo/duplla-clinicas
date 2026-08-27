import { SummaryCard } from "@/components/dashboard/summary-card";
import { SalesFunnel } from "@/components/dashboard/sales-funnel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SALES_FUNNEL, SUMMARY_METRICS } from "@/lib/mock-data/dashboard";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral do atendimento da sua clínica
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SUMMARY_METRICS.map((metric) => (
          <SummaryCard key={metric.label} metric={metric} />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Funil de vendas</CardTitle>
        </CardHeader>
        <CardContent>
          <SalesFunnel data={SALES_FUNNEL} />
        </CardContent>
      </Card>
    </div>
  );
}
