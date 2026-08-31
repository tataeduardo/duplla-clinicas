import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SummaryMetric } from "@/lib/mock-data/dashboard";

function formatValue(metric: SummaryMetric): string {
  return metric.format === "percent" ? `${metric.value}%` : `${metric.value}`;
}

export function MetricPill({ metric }: { metric: SummaryMetric }) {
  const isUp = metric.trend.direction === "up";

  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 sm:flex-col sm:items-start sm:justify-normal sm:gap-1 sm:px-4 sm:py-3">
      <span className="text-xs text-muted-foreground">{metric.label}</span>
      <div className="flex items-center gap-2">
        <span className="text-lg font-semibold">{formatValue(metric)}</span>
        <span
          className={cn(
            "flex items-center gap-0.5 text-xs font-medium",
            isUp ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400",
          )}
        >
          {isUp ? (
            <ArrowUpRight className="h-3 w-3" />
          ) : (
            <ArrowDownRight className="h-3 w-3" />
          )}
          {metric.trend.delta}%
        </span>
      </div>
    </div>
  );
}
