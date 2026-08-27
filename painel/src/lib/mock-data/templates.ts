export interface Template {
  id: string;
  nome: string;
  categoria: string;
  texto: string;
}

export const TEMPLATES: Template[] = [
  {
    id: "1",
    nome: "Reengajamento 24h",
    categoria: "Reengajamento",
    texto:
      "Oi {{nome}}! Notamos que sua conversa com a clínica ficou parada. Ainda podemos te ajudar com sua dúvida?",
  },
  {
    id: "2",
    nome: "Confirmação de agendamento",
    categoria: "Agendamento",
    texto:
      "Olá {{nome}}, confirmando seu horário na {{clinica}} para {{data}} às {{hora}}. Podemos contar com você?",
  },
  {
    id: "3",
    nome: "Lembrete de retorno",
    categoria: "Retorno",
    texto:
      "Oi {{nome}}! Já faz um tempo desde sua última visita. Que tal agendar um retorno para manter seu tratamento em dia?",
  },
  {
    id: "4",
    nome: "Promoção sazonal",
    categoria: "Marketing",
    texto:
      "{{nome}}, temos uma condição especial este mês para clareamento dental. Quer saber mais?",
  },
];

export interface LeadElegivel {
  id: string;
  nome: string;
  telefone: string;
}

export const LEADS_JANELA_EXPIRADA: LeadElegivel[] = [
  { id: "10", nome: "Bruno Ferreira", telefone: "+55 11 99876-5432" },
  { id: "11", nome: "Larissa Prado", telefone: "+55 21 98765-4321" },
  { id: "12", nome: "Diego Martins", telefone: "+55 41 91234-9876" },
];
