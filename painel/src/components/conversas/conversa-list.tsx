"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "./status-badge";
import { cn } from "@/lib/utils";
import type { ConversaResumo } from "@/lib/api/conversas";

function formatarHorarioRelativo(iso: string): string {
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.round(minutos / 60);
  return `há ${horas}h`;
}

interface ConversaListProps {
  conversas: ConversaResumo[];
  selecionadaId: string;
  onSelecionar: (id: string) => void;
}

export function ConversaList({ conversas, selecionadaId, onSelecionar }: ConversaListProps) {
  const [busca, setBusca] = useState("");

  const conversasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return conversas;
    return conversas.filter(
      (conversa) =>
        (conversa.nome ?? "").toLowerCase().includes(termo) ||
        conversa.telefone.toLowerCase().includes(termo),
    );
  }, [busca, conversas]);

  return (
    <div className="flex h-full w-full flex-col border-r">
      <div className="border-b p-3">
        <Input
          placeholder="Buscar por nome ou telefone"
          value={busca}
          onChange={(event) => setBusca(event.target.value)}
        />
      </div>
      <div className="flex-1 overflow-y-auto">
        {conversasFiltradas.map((conversa) => {
          const ultimaMensagem = conversa.ultimaMensagem;
          return (
            <button
              key={conversa.leadId}
              type="button"
              onClick={() => onSelecionar(conversa.leadId)}
              className={cn(
                "flex w-full flex-col gap-1 border-b px-4 py-3 text-left transition-colors",
                conversa.leadId === selecionadaId
                  ? "bg-brand-magenta/10 hover:bg-brand-magenta/15"
                  : "hover:bg-muted",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{conversa.nome ?? conversa.telefone}</span>
                <StatusBadge status={conversa.status} />
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {ultimaMensagem?.conteudo ?? "Sem mensagens"}
              </p>
              <span className="text-xs text-muted-foreground">
                {ultimaMensagem ? formatarHorarioRelativo(ultimaMensagem.enviadaEm) : ""}
              </span>
            </button>
          );
        })}
        {conversasFiltradas.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">Nenhuma conversa encontrada.</p>
        )}
      </div>
    </div>
  );
}
