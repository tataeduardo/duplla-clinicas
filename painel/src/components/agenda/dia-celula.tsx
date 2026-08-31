"use client";

import { cn } from "@/lib/utils";
import type { Agendamento } from "@/lib/api/agendamentos";
import { formatarHorario } from "./calendario-utils";

interface DiaCelulaProps {
  data: Date;
  mesReferencia: Date;
  agendamentosDoDia: Agendamento[];
  onAbrirDetalhe: (data: Date) => void;
}

export function DiaCelula({
  data,
  mesReferencia,
  agendamentosDoDia,
  onAbrirDetalhe,
}: DiaCelulaProps) {
  const foraDoMes = data.getMonth() !== mesReferencia.getMonth();
  const hoje = new Date();
  const ehHoje =
    data.getDate() === hoje.getDate() &&
    data.getMonth() === hoje.getMonth() &&
    data.getFullYear() === hoje.getFullYear();

  const visiveis = agendamentosDoDia.slice(0, 2);
  const restantes = agendamentosDoDia.length - visiveis.length;

  return (
    <button
      type="button"
      onClick={() => onAbrirDetalhe(data)}
      className={cn(
        "flex min-h-24 flex-col items-start gap-1 border-b border-r p-2 text-left transition-colors hover:bg-muted",
        foraDoMes && "bg-muted/30 text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium",
          ehHoje && "bg-brand-magenta text-brand-magenta-foreground",
        )}
      >
        {data.getDate()}
      </span>
      <div className="flex w-full flex-col gap-0.5">
        {visiveis.map((agendamento) => (
          <span
            key={agendamento.id}
            className={cn(
              "truncate rounded px-1.5 py-0.5 text-[10px] font-medium",
              agendamento.status === "cancelado"
                ? "bg-muted text-muted-foreground line-through"
                : "bg-brand-magenta/10 text-brand-magenta",
            )}
          >
            {formatarHorario(agendamento.dataHora)} {agendamento.leadNome ?? "Lead sem nome"}
          </span>
        ))}
        {restantes > 0 && (
          <span className="text-[10px] font-medium text-muted-foreground">
            +{restantes} mais
          </span>
        )}
      </div>
    </button>
  );
}
