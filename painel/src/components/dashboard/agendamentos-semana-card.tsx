"use client";

import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AgendamentosDia, SummaryMetric } from "@/lib/api/dashboard";

interface AgendamentosSemanaCardProps {
  metric: SummaryMetric;
  dadosSemana: AgendamentosDia[];
}

export function AgendamentosSemanaCard({ metric, dadosSemana }: AgendamentosSemanaCardProps) {
  return (
    <Card className="flex flex-col transition-shadow hover:shadow-md">
      <CardHeader className="flex flex-row items-start justify-between">
        <div>
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {metric.label}
          </CardTitle>
          <p className="mt-1 text-3xl font-semibold">{metric.value}</p>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-muted/10">
          <CalendarCheck className="h-4 w-4 text-accent-muted" />
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="h-40 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={dadosSemana}
              margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            >
              <defs>
                <linearGradient id="agendamentosGradiente" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent-muted)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--accent-muted)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeOpacity={0.6}
              />
              <XAxis
                dataKey="dia"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={24}
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <Tooltip
                cursor={{ stroke: "var(--accent-muted)", strokeWidth: 1, strokeDasharray: "4 4" }}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                  color: "var(--popover-foreground)",
                }}
                labelStyle={{ color: "var(--muted-foreground)", marginBottom: 4 }}
                formatter={(value) => [`${value} agendamentos`, ""]}
              />
              <Area
                type="monotone"
                dataKey="quantidade"
                stroke="var(--accent-muted)"
                strokeWidth={2}
                fill="url(#agendamentosGradiente)"
                dot={{ r: 3, fill: "var(--accent-muted)", strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <Link
          href="/agenda"
          className={buttonVariants({ variant: "outline", className: "w-full" })}
        >
          Ver agenda completa
        </Link>
      </CardContent>
    </Card>
  );
}
