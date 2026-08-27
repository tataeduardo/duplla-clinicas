"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { ConversaList } from "./conversa-list";
import { ConversaDetail } from "./conversa-detail";
import { getConversasMock, type Conversa } from "@/lib/mock-data/conversas";

export function ConversasView() {
  const [conversas, setConversas] = useState<Conversa[] | null>(null);
  const [selecionadaId, setSelecionadaId] = useState("");

  useEffect(() => {
    setConversas(getConversasMock());
  }, []);

  const conversaSelecionada = useMemo(
    () => conversas?.find((conversa) => conversa.id === selecionadaId),
    [conversas, selecionadaId],
  );

  function handleTogglePausado() {
    setConversas((atual) =>
      (atual ?? []).map((conversa) =>
        conversa.id === selecionadaId
          ? {
              ...conversa,
              status: conversa.status === "pausado" ? "respondendo" : "pausado",
            }
          : conversa,
      ),
    );
  }

  function handleEnviarMensagem(texto: string) {
    setConversas((atual) =>
      (atual ?? []).map((conversa) =>
        conversa.id === selecionadaId
          ? {
              ...conversa,
              mensagens: [
                ...conversa.mensagens,
                {
                  id: `${conversa.id}-${conversa.mensagens.length + 1}`,
                  origem: "clinica" as const,
                  conteudo: texto,
                  enviadaEm: new Date().toISOString(),
                },
              ],
            }
          : conversa,
      ),
    );
  }

  if (!conversas) {
    return (
      <div className="flex h-[calc(100vh-8rem)] items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando conversas...
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] overflow-hidden rounded-lg border bg-background">
      <div className={cn("w-full shrink-0 md:w-80", selecionadaId && "hidden md:block")}>
        <ConversaList
          conversas={conversas}
          selecionadaId={selecionadaId}
          onSelecionar={setSelecionadaId}
        />
      </div>
      <div className={cn("w-full flex-1", !selecionadaId && "hidden md:flex")}>
        {conversaSelecionada ? (
          <ConversaDetail
            conversa={conversaSelecionada}
            onTogglePausado={handleTogglePausado}
            onEnviarMensagem={handleEnviarMensagem}
            onVoltar={() => setSelecionadaId("")}
          />
        ) : (
          <div className="hidden flex-1 items-center justify-center text-sm text-muted-foreground md:flex">
            Selecione uma conversa
          </div>
        )}
      </div>
    </div>
  );
}
