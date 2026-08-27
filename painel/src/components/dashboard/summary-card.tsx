import type { LucideIcon } from "lucide-react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarCheck,
  MessageCircle,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { SummaryMetric } from "@/lib/mock-data/dashboard";

const ICONS: Record<SummaryMetric["icon"], LucideIcon> = {
  conversas: MessageCircle,
  agendamentos: CalendarCheck,
  leads: UserPlus,
  conversao: TrendingUp,
};

function formatValue(metric: SummaryMetric): string {
  return metric.format === "percent" ? `${metric.value}%` : `${metric.value}`;
}

export function SummaryCard({ metric }: { metric: SummaryMetric }) {
  const isUp = metric.trend.direction === "up";
  const Icon = ICONS[metric.icon];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {metric.label}
        </CardTitle>
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-magenta/10">
          <Icon className="h-4 w-4 text-brand-magenta" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold">{formatValue(metric)}</div>
        <div
          className={cn(
            "mt-1 flex items-center gap-1 text-xs font-medium",
            isUp
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-red-600 dark:text-red-400",
          )}
        >
          {isUp ? (
            <ArrowUpRight className="h-3 w-3" />
          ) : (
            <ArrowDownRight className="h-3 w-3" />
          )}
          {isUp ? "+" : "-"}
          {metric.trend.delta}% vs. período anterior
        </div>
      </CardContent>
    </Card>
  );
}
