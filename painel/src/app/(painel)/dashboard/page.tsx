import {
  CalendarCheck,
  MessageCircle,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { SalesFunnel } from "@/components/dashboard/sales-funnel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SALES_FUNNEL, SUMMARY_METRICS } from "@/lib/mock-data/dashboard";

const ICONS = [MessageCircle, CalendarCheck, UserPlus, TrendingUp];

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
        {SUMMARY_METRICS.map((metric, index) => (
          <SummaryCard key={metric.label} metric={metric} icon={ICONS[index]} />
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
