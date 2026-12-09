"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/conversas/status-badge";
import { listarConversas, type ConversaResumo } from "@/lib/api/conversas";
import { SessaoExpiradaError } from "@/lib/api/sessao";
import type { SummaryMetric } from "@/lib/api/dashboard";

function formatarHorarioRelativo(iso: string): string {
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.round(minutos / 60);
  return `há ${horas}h`;
}

const MAX_CONVERSAS = 5;

export function ConversasDestaqueCard({ metric }: { metric: SummaryMetric }) {
  const router = useRouter();
  const [conversas, setConversas] = useState<ConversaResumo[] | null>(null);

  useEffect(() => {
    listarConversas()
      .then((resumos) => {
        // Prioriza conversas pausadas (aguardando atendimento); se não houver
        // nenhuma, ou para completar os slots restantes, usa as mais recentes.
        const pausadas = resumos.filter((r) => r.status === "pausado");
        const restante = resumos
          .filter((r) => r.status !== "pausado")
          .slice(0, Math.max(0, MAX_CONVERSAS - pausadas.length));
        setConversas([...pausadas, ...restante].slice(0, MAX_CONVERSAS));
      })
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setConversas([]);
      });
  }, [router]);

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
          <MessageCircle className="h-4 w-4 text-accent-muted" />
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex-1 space-y-2.5">
          {conversas === null ? (
            <p className="text-sm text-muted-foreground">Carregando...</p>
          ) : conversas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma conversa aguardando atendimento.</p>
          ) : (
            conversas.map((conversa) => {
              const ultimaMensagem = conversa.ultimaMensagem;
              return (
                <div
                  key={conversa.leadId}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:border-accent-muted/50 hover:bg-accent-muted/5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {conversa.nome ?? conversa.telefone}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {ultimaMensagem?.conteudo ?? "Sem mensagens"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusBadge status={conversa.status} />
                    {ultimaMensagem && (
                      <span className="text-[10px] text-muted-foreground">
                        {formatarHorarioRelativo(ultimaMensagem.enviadaEm)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
        <Link href="/conversas" className={buttonVariants({ className: "w-full" })}>
          Ver todas as conversas
        </Link>
      </CardContent>
    </Card>
  );
}
