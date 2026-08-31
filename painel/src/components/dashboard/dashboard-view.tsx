"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AgendamentosSemanaCard } from "./agendamentos-semana-card";
import { ConversasDestaqueCard } from "./conversas-destaque-card";
import { MetricPill } from "./metric-pill";
import { SalesFunnel } from "./sales-funnel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchDashboardData, getMetric, type DashboardData } from "@/lib/api/dashboard";
import { SessaoExpiradaError } from "@/lib/api/sessao";

export function DashboardView() {
  const router = useRouter();
  const [dados, setDados] = useState<DashboardData | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    fetchDashboardData()
      .then(setDados)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
      });
  }, [router]);

  if (erro) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Não foi possível carregar os dados do dashboard.
      </div>
    );
  }

  if (!dados) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando...
      </div>
    );
  }

  const conversasMetric = getMetric(dados.metricas, "conversas");
  const agendamentosMetric = getMetric(dados.metricas, "agendamentos");

  return (
    <div className="rounded-xl border bg-dashboard-background p-5 sm:p-8">
      <div className="grid grid-cols-2 divide-y divide-border rounded-lg border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {dados.metricas.map((metric) => (
          <MetricPill key={metric.label} metric={metric} />
        ))}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <ConversasDestaqueCard metric={conversasMetric} />
        <AgendamentosSemanaCard metric={agendamentosMetric} dadosSemana={dados.agendamentosSemana} />
      </div>

      <Card className="mt-10">
        <CardHeader>
          <CardTitle>Funil de vendas</CardTitle>
        </CardHeader>
        <CardContent>
          <SalesFunnel data={dados.funil} />
        </CardContent>
      </Card>
    </div>
  );
}
