import { SessaoExpiradaError } from "./sessao";

export type StatusAgendamento = "confirmado" | "cancelado" | "concluido";

export interface Agendamento {
  id: string;
  leadId: string;
  leadNome: string | null;
  observacoes: string | null;
  dataHora: string;
  status: StatusAgendamento;
}

export type CriarAgendamentoPayload =
  | { leadId: string; dataHora: string; observacoes: string }
  | { leadNovo: { nome: string; telefone: string }; dataHora: string; observacoes: string };

export interface AtualizarAgendamentoPayload {
  dataHora?: string;
  observacoes?: string | null;
  status?: StatusAgendamento;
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

export async function fetchAgendamentos(mes: string): Promise<Agendamento[]> {
  const resposta = await fetch(`/api/painel/agendamentos?mes=${encodeURIComponent(mes)}`);
  return tratarResposta<Agendamento[]>(resposta, "Não foi possível carregar os agendamentos");
}

export async function criarAgendamento(
  payload: CriarAgendamentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/agendamentos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível criar o agendamento");
}

export async function atualizarAgendamento(
  id: string,
  payload: AtualizarAgendamentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/agendamentos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível atualizar o agendamento");
}
