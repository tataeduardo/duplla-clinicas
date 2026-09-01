import { SessaoExpiradaError } from "./sessao";

export interface DisponibilidadeBloco {
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
}

export interface Profissional {
  id: string;
  nome: string;
  especialidade: string;
  ativo: boolean;
  disponibilidade: DisponibilidadeBloco[];
}

export interface SalvarProfissionalPayload {
  nome: string;
  especialidade: string;
  disponibilidade: DisponibilidadeBloco[];
}

export interface AtualizarProfissionalPayload {
  nome?: string;
  especialidade?: string;
  ativo?: boolean;
  disponibilidade?: DisponibilidadeBloco[];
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

export async function fetchProfissionais(): Promise<Profissional[]> {
  const resposta = await fetch("/api/painel/profissionais");
  return tratarResposta<Profissional[]>(resposta, "Não foi possível carregar os profissionais");
}

export async function criarProfissional(
  payload: SalvarProfissionalPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/profissionais", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível criar o profissional");
}

export async function atualizarProfissional(
  id: string,
  payload: AtualizarProfissionalPayload,
): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/profissionais/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível atualizar o profissional");
}
