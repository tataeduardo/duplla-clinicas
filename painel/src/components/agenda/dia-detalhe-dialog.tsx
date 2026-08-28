"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Agendamento } from "@/lib/mock-data/agendamentos";
import { formatarHorario } from "./calendario-utils";

function formatarData(data: Date): string {
  return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

interface DiaDetalheDialogProps {
  data: Date | null;
  agendamentos: Agendamento[];
  onFechar: () => void;
}

export function DiaDetalheDialog({ data, agendamentos, onFechar }: DiaDetalheDialogProps) {
  return (
    <Dialog open={data !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{data ? formatarData(data) : ""}</DialogTitle>
        </DialogHeader>
        {agendamentos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum agendamento neste dia.</p>
        ) : (
          <ul className="space-y-2">
            {agendamentos.map((agendamento) => (
              <li
                key={agendamento.id}
                className="flex items-center justify-between rounded-md border p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{agendamento.leadNome}</p>
                  <p className="text-muted-foreground">{agendamento.servico}</p>
                </div>
                <span className="font-medium text-brand-magenta">
                  {formatarHorario(agendamento.dataHora)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
