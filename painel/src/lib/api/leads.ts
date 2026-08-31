import { SessaoExpiradaError } from "./sessao";

export interface Lead {
  id: string;
  nome: string | null;
  telefone: string;
}

export async function fetchLeads(): Promise<Lead[]> {
  const resposta = await fetch("/api/painel/leads");

  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os leads");
  }

  return resposta.json();
}
