"use client";

import { useState } from "react";
import { ArrowLeft, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "./status-badge";
import { Janela24hBadge } from "./janela-24h-badge";
import { MensagemBubble } from "./mensagem-bubble";
import type { ConversaDetalhe } from "@/lib/api/conversas";

interface ConversaDetailProps {
  conversa: ConversaDetalhe;
  onTogglePausado: () => void;
  onEnviarMensagem: (texto: string) => Promise<boolean>;
  onVoltar: () => void;
}

export function ConversaDetail({
  conversa,
  onTogglePausado,
  onEnviarMensagem,
  onVoltar,
}: ConversaDetailProps) {
  const [rascunho, setRascunho] = useState("");
  const [enviando, setEnviando] = useState(false);
  const pausado = conversa.lead.status === "pausado";
  const janelaExpirada =
    !conversa.lead.janela24hExpiraEm ||
    new Date(conversa.lead.janela24hExpiraEm).getTime() <= Date.now();

  async function handleEnviar() {
    const texto = rascunho.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    try {
      const sucesso = await onEnviarMensagem(texto);
      if (sucesso) {
        setRascunho("");
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex h-full flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div className="flex items-center gap-3">
          <Button
            size="icon"
            variant="ghost"
            className="md:hidden"
            onClick={onVoltar}
            aria-label="Voltar para a lista"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <p className="font-medium">{conversa.lead.nome ?? conversa.lead.telefone}</p>
            <p className="text-sm text-muted-foreground">{conversa.lead.telefone}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={conversa.lead.status} />
          {conversa.lead.janela24hExpiraEm && (
            <Janela24hBadge expiraEm={conversa.lead.janela24hExpiraEm} />
          )}
          <Button size="sm" variant={pausado ? "default" : "outline"} onClick={onTogglePausado}>
            {pausado ? (
              <>
                <Play className="h-4 w-4" /> Retomar agente
              </>
            ) : (
              <>
                <Pause className="h-4 w-4" /> Pausar agente
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {conversa.mensagens.map((mensagem) => (
          <MensagemBubble key={mensagem.id} mensagem={mensagem} />
        ))}
      </div>

      <div className="border-t p-4">
        <Textarea
          value={rascunho}
          onChange={(event) => setRascunho(event.target.value)}
          placeholder={
            !pausado
              ? "Pause o agente para responder manualmente"
              : janelaExpirada
                ? "A janela de 24h para responder esse paciente expirou"
                : "Digite sua resposta..."
          }
          disabled={!pausado || janelaExpirada}
          rows={2}
        />
        <div className="mt-2 flex justify-end">
          <Button
            size="sm"
            disabled={!pausado || !rascunho.trim() || janelaExpirada || enviando}
            onClick={handleEnviar}
          >
            Enviar
          </Button>
        </div>
      </div>
    </div>
  );
}
