import { SessaoExpiradaError } from "./sessao";

export interface ItemConhecimento {
  id: string;
  titulo: string;
  conteudo: string;
  tags: string[];
}

export interface SalvarItemConhecimentoPayload {
  titulo: string;
  conteudo: string;
  tags: string[];
}

async function tratarResposta<T>(resposta: Response, mensagemErro: string): Promise<T> {
  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    throw new Error(mensagemErro);
  }

  return resposta.json();
}

export async function fetchItensConhecimento(): Promise<ItemConhecimento[]> {
  const resposta = await fetch("/api/painel/base-conhecimento");
  return tratarResposta<ItemConhecimento[]>(
    resposta,
    "Não foi possível carregar a base de conhecimento",
  );
}

export async function criarItemConhecimento(
  payload: SalvarItemConhecimentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/base-conhecimento", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível criar o item");
}

export async function atualizarItemConhecimento(
  id: string,
  payload: SalvarItemConhecimentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/base-conhecimento/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível atualizar o item");
}

export async function excluirItemConhecimento(id: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/base-conhecimento/${id}`, {
    method: "DELETE",
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível excluir o item");
}
