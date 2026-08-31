"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Agendamento } from "@/lib/api/agendamentos";

interface ExcluirAgendamentoAlertDialogProps {
  agendamento: Agendamento | null;
  onCancelar: () => void;
  onConfirmar: () => void;
}

export function ExcluirAgendamentoAlertDialog({
  agendamento,
  onCancelar,
  onConfirmar,
}: ExcluirAgendamentoAlertDialogProps) {
  return (
    <AlertDialog open={agendamento !== null} onOpenChange={(valor) => !valor && onCancelar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Excluir agendamento de &quot;{agendamento?.leadNome ?? "lead sem nome"}&quot;?
          </AlertDialogTitle>
          <AlertDialogDescription>
            O agendamento será marcado como cancelado. Ele deixa de contar como ativo, mas o
            histórico é mantido.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline">Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirmar}>
            Excluir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
