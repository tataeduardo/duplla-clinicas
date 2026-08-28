"use client";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { HorarioDia } from "@/lib/mock-data/configuracoes";

interface HorarioDiaRowProps {
  horario: HorarioDia;
  onAlterar: (horario: HorarioDia) => void;
}

export function HorarioDiaRow({ horario, onAlterar }: HorarioDiaRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b py-3 last:border-b-0">
      <div className="flex w-32 items-center gap-2">
        <Switch
          checked={horario.ativo}
          onCheckedChange={(ativo) => onAlterar({ ...horario, ativo })}
          aria-label={horario.dia}
        />
        <span className="text-sm font-medium">{horario.dia}</span>
      </div>
      {horario.ativo ? (
        <div className="flex items-center gap-2">
          <Input
            type="time"
            value={horario.abertura}
            onChange={(event) => onAlterar({ ...horario, abertura: event.target.value })}
            className="w-28"
            aria-label={`Horário de abertura — ${horario.dia}`}
          />
          <span className="text-sm text-muted-foreground">até</span>
          <Input
            type="time"
            value={horario.fechamento}
            onChange={(event) => onAlterar({ ...horario, fechamento: event.target.value })}
            className="w-28"
            aria-label={`Horário de fechamento — ${horario.dia}`}
          />
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">Fechado</span>
      )}
    </div>
  );
}
