"use client";

import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

type Nivel = "verde" | "ambar" | "vermelho";

function formatarTempoRestante(expiraEm: string): { texto: string; nivel: Nivel } {
  const restanteMs = new Date(expiraEm).getTime() - Date.now();
  const restanteMin = Math.max(0, Math.round(restanteMs / 60000));
  const horas = Math.floor(restanteMin / 60);
  const minutos = restanteMin % 60;
  const texto = restanteMin <= 0 ? "Janela expirada" : `${horas}h ${minutos}min restantes`;

  let nivel: Nivel = "verde";
  if (restanteMin <= 0 || restanteMin < 120) {
    nivel = "vermelho";
  } else if (restanteMin < 360) {
    nivel = "ambar";
  }

  return { texto, nivel };
}

const NIVEL_CLASSNAME: Record<Nivel, string> = {
  verde: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  ambar: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
  vermelho: "bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400",
};

export function Janela24hBadge({ expiraEm }: { expiraEm: string }) {
  const { texto, nivel } = formatarTempoRestante(expiraEm);

  return (
    <span
      title="Depois desse prazo, só é possível reabrir a conversa com um template aprovado pela Meta"
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        NIVEL_CLASSNAME[nivel],
      )}
    >
      <Clock className="h-3 w-3" />
      {texto}
    </span>
  );
}
