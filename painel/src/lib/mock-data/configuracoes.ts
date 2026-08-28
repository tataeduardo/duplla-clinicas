export interface HorarioDia {
  dia: string;
  ativo: boolean;
  abertura: string;
  fechamento: string;
}

export interface ConfiguracoesClinica {
  nome: string;
  tipo: "odontologica" | "estetica" | "outro";
  telefoneWhatsapp: string;
  tomDeVoz: string;
  duracaoPadraoMinutos: number;
  antecedenciaMinimaHoras: number;
  horarioFuncionamento: HorarioDia[];
}

export const CONFIGURACOES_INICIAIS: ConfiguracoesClinica = {
  nome: "Clínica Sorriso",
  tipo: "odontologica",
  telefoneWhatsapp: "+55 11 91234-0000",
  tomDeVoz:
    "Seja acolhedor e profissional. Use uma linguagem simples, sem jargões técnicos. Sempre confirme o nome do paciente antes de agendar.",
  duracaoPadraoMinutos: 60,
  antecedenciaMinimaHoras: 2,
  horarioFuncionamento: [
    { dia: "Segunda", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Terça", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Quarta", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Quinta", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Sexta", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Sábado", ativo: true, abertura: "09:00", fechamento: "13:00" },
    { dia: "Domingo", ativo: false, abertura: "09:00", fechamento: "13:00" },
  ],
};
