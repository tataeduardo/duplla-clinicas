import { SessaoExpiradaError } from "./sessao";

export type ConversaStatus = "ativo" | "pausado";
export type OrigemMensagem = "lead" | "agente" | "clinica";

export interface Mensagem {
  id: string;
  origem: OrigemMensagem;
  conteudo: string;
  enviadaEm: string;
}

export interface ConversaResumo {
  leadId: string;
  nome: string | null;
  telefone: string;
  status: ConversaStatus;
  ultimaMensagem: { conteudo: string; enviadaEm: string } | null;
  janela24hExpiraEm: string | null;
}

export interface ConversaDetalhe {
  lead: {
    id: string;
    nome: string | null;
    telefone: string;
    status: ConversaStatus;
    janela24hExpiraEm: string | null;
  };
  mensagens: Mensagem[];
}

async function tratarResposta<T>(resposta: Response, mensagemErro: string): Promise<T> {
  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    const mensagem =
      corpo && typeof corpo === "object" && typeof (corpo as { error?: unknown }).error === "string"
        ? (corpo as { error: string }).error
        : mensagemErro;
    throw new Error(mensagem);
  }
  return resposta.json();
}

export async function listarConversas(): Promise<ConversaResumo[]> {
  const resposta = await fetch("/api/painel/conversas");
  return tratarResposta<ConversaResumo[]>(resposta, "Não foi possível carregar as conversas");
}

export async function buscarConversa(leadId: string): Promise<ConversaDetalhe> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}`);
  return tratarResposta<ConversaDetalhe>(resposta, "Não foi possível carregar a conversa");
}

export async function pausarAgente(leadId: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}/pausar`, { method: "POST" });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível pausar o agente");
}

export async function retomarAgente(leadId: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}/retomar`, { method: "POST" });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível retomar o agente");
}

export async function enviarMensagemManual(leadId: string, texto: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}/mensagens`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texto }),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível enviar a mensagem");
}
