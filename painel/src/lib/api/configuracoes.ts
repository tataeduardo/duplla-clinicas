import { SessaoExpiradaError } from "./sessao";

export interface HorarioDia {
  dia: string;
  ativo: boolean;
  abertura: string;
  fechamento: string;
}

export type TipoClinica = "odontologica" | "estetica" | "outro";

export interface ConfiguracoesClinica {
  nome: string;
  tipo: TipoClinica | null;
  telefoneWhatsapp: string | null;
  promptCustomizado: string | null;
  horarioFuncionamento: HorarioDia[] | null;
  duracaoPadraoMinutos: number;
  antecedenciaMinimaHoras: number;
  servicosPrestados: string[] | null;
  whatsappPhoneNumberId: string | null;
  whatsappConfigurado: boolean;
}

export interface AtualizarConfiguracoesPayload {
  nome?: string;
  tipo?: TipoClinica;
  promptCustomizado?: string | null;
  horarioFuncionamento?: HorarioDia[];
  duracaoPadraoMinutos?: number;
  antecedenciaMinimaHoras?: number;
  servicosPrestados?: string[];
  whatsappPhoneNumberId?: string | null;
  whatsappAccessToken?: string | null;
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

export async function fetchConfiguracoes(): Promise<ConfiguracoesClinica> {
  const resposta = await fetch("/api/painel/clinica");
  return tratarResposta<ConfiguracoesClinica>(resposta, "Não foi possível carregar as configurações");
}

export async function salvarConfiguracoes(
  payload: AtualizarConfiguracoesPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/clinica", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível salvar as configurações");
}

export async function testarConexaoWhatsapp(telefone: string): Promise<{ ok: true }> {
  const resposta = await fetch("/api/painel/clinica/whatsapp-teste", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ telefone }),
  });
  return tratarResposta<{ ok: true }>(resposta, "Não foi possível enviar a mensagem de teste");
}
