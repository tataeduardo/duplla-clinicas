"use client";

import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import type { FunnelStage } from "@/lib/mock-data/dashboard";

const STAGE_COLORS = ["#9ca3af", "#f9a8d4", "#f472b6", "#FF1694"];

export function SalesFunnel({ data }: { data: FunnelStage[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 8, right: 40, bottom: 8, left: 8 }}
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="stage"
            width={120}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
          />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={28}>
            <LabelList
              dataKey="value"
              position="right"
              style={{ fontSize: 13, fontWeight: 600, fill: "var(--foreground)" }}
            />
            {data.map((entry, index) => (
              <Cell
                key={entry.stage}
                fill={STAGE_COLORS[index] ?? STAGE_COLORS[STAGE_COLORS.length - 1]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
