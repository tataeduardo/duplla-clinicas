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
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";

interface ExcluirItemAlertDialogProps {
  item: ItemConhecimento | null;
  onCancelar: () => void;
  onConfirmar: () => void;
}

export function ExcluirItemAlertDialog({
  item,
  onCancelar,
  onConfirmar,
}: ExcluirItemAlertDialogProps) {
  return (
    <AlertDialog open={item !== null} onOpenChange={(valor) => !valor && onCancelar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir &quot;{item?.titulo}&quot;?</AlertDialogTitle>
          <AlertDialogDescription>
            Essa ação não pode ser desfeita. O item será removido da base de
            conhecimento do agente.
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
