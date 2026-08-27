import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { SummaryMetric } from "@/lib/mock-data/dashboard";

interface SummaryCardProps {
  metric: SummaryMetric;
  icon: LucideIcon;
}

export function SummaryCard({ metric, icon: Icon }: SummaryCardProps) {
  const isUp = metric.trend.direction === "up";

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {metric.label}
        </CardTitle>
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-magenta/10">
          <Icon className="h-4 w-4 text-brand-magenta" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold">{metric.value}</div>
        <div
          className={cn(
            "mt-1 flex items-center gap-1 text-xs font-medium",
            isUp ? "text-emerald-600" : "text-red-600",
          )}
        >
          {isUp ? (
            <ArrowUpRight className="h-3 w-3" />
          ) : (
            <ArrowDownRight className="h-3 w-3" />
          )}
          {metric.trend.value} vs. período anterior
        </div>
      </CardContent>
    </Card>
  );
}
