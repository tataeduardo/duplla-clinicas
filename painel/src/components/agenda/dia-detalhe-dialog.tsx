"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Agendamento } from "@/lib/api/agendamentos";
import { formatarHorario } from "./calendario-utils";

function formatarData(data: Date): string {
  return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

const STATUS_LABEL: Record<Agendamento["status"], string> = {
  confirmado: "Confirmado",
  cancelado: "Cancelado",
  concluido: "Concluído",
};

interface DiaDetalheDialogProps {
  data: Date | null;
  agendamentos: Agendamento[];
  onFechar: () => void;
  onNovo: () => void;
  onEditar: (agendamento: Agendamento) => void;
  onExcluir: (agendamento: Agendamento) => void;
}

export function DiaDetalheDialog({
  data,
  agendamentos,
  onFechar,
  onNovo,
  onEditar,
  onExcluir,
}: DiaDetalheDialogProps) {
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
                className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">
                      {agendamento.leadNome ?? "Lead sem nome"}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                        agendamento.status === "cancelado" &&
                          "bg-muted text-muted-foreground",
                        agendamento.status === "concluido" &&
                          "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                        agendamento.status === "confirmado" &&
                          "bg-brand-magenta/10 text-brand-magenta",
                      )}
                    >
                      {STATUS_LABEL[agendamento.status]}
                    </span>
                  </div>
                  {agendamento.observacoes && (
                    <p className="truncate text-muted-foreground">{agendamento.observacoes}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="mr-1 font-medium text-brand-magenta">
                    {formatarHorario(agendamento.dataHora)}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Editar agendamento"
                    onClick={() => onEditar(agendamento)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Excluir agendamento"
                    onClick={() => onExcluir(agendamento)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" className="w-full" onClick={onNovo}>
            <Plus className="h-4 w-4" />
            Novo agendamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
