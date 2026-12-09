"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ConversaList } from "./conversa-list";
import { ConversaDetail } from "./conversa-detail";
import {
  listarConversas,
  buscarConversa,
  pausarAgente,
  retomarAgente,
  enviarMensagemManual,
  type ConversaResumo,
  type ConversaDetalhe,
} from "@/lib/api/conversas";

const INTERVALO_LISTA_MS = 15_000;
const INTERVALO_DETALHE_MS = 5_000;

export function ConversasView() {
  const [conversas, setConversas] = useState<ConversaResumo[] | null>(null);
  const [selecionadaId, setSelecionadaId] = useState("");
  const [detalhe, setDetalhe] = useState<ConversaDetalhe | null>(null);

  const recarregarLista = useCallback(async () => {
    try {
      setConversas(await listarConversas());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar as conversas");
    }
  }, []);

  const recarregarDetalhe = useCallback(async (leadId: string) => {
    try {
      setDetalhe(await buscarConversa(leadId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar a conversa");
    }
  }, []);

  useEffect(() => {
    recarregarLista();
    const intervalo = setInterval(recarregarLista, INTERVALO_LISTA_MS);
    return () => clearInterval(intervalo);
  }, [recarregarLista]);

  useEffect(() => {
    if (!selecionadaId) {
      setDetalhe(null);
      return;
    }
    recarregarDetalhe(selecionadaId);
    const intervalo = setInterval(() => recarregarDetalhe(selecionadaId), INTERVALO_DETALHE_MS);
    return () => clearInterval(intervalo);
  }, [selecionadaId, recarregarDetalhe]);

  async function handleTogglePausado() {
    if (!detalhe) return;
    try {
      if (detalhe.lead.status === "pausado") {
        await retomarAgente(selecionadaId);
      } else {
        await pausarAgente(selecionadaId);
      }
      await Promise.all([recarregarDetalhe(selecionadaId), recarregarLista()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alterar o status do agente");
    }
  }

  async function handleEnviarMensagem(texto: string) {
    try {
      await enviarMensagemManual(selecionadaId, texto);
      await Promise.all([recarregarDetalhe(selecionadaId), recarregarLista()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar a mensagem");
    }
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
        {detalhe ? (
          <ConversaDetail
            conversa={detalhe}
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
