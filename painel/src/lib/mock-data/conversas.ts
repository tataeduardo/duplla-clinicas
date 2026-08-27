export type ConversaStatus = "respondendo" | "pausado" | "aguardando";
export type OrigemMensagem = "lead" | "agente" | "clinica";

export interface Mensagem {
  id: string;
  origem: OrigemMensagem;
  conteudo: string;
  enviadaEm: string;
}

export interface Conversa {
  id: string;
  leadNome: string;
  leadTelefone: string;
  status: ConversaStatus;
  janela24hExpiraEm: string;
  mensagens: Mensagem[];
}

function horasAtras(horas: number): string {
  return new Date(Date.now() - horas * 60 * 60 * 1000).toISOString();
}

function minutosAtras(minutos: number): string {
  return new Date(Date.now() - minutos * 60 * 1000).toISOString();
}

function horasNoFuturo(horas: number): string {
  return new Date(Date.now() + horas * 60 * 60 * 1000).toISOString();
}

export function getConversasMock(): Conversa[] {
  return [
    {
      id: "1",
      leadNome: "Marina Costa",
      leadTelefone: "+55 11 91234-5678",
      status: "respondendo",
      janela24hExpiraEm: horasNoFuturo(22),
      mensagens: [
        {
          id: "1-1",
          origem: "lead",
          conteudo: "Oi, vocês fazem clareamento dental?",
          enviadaEm: horasAtras(2),
        },
        {
          id: "1-2",
          origem: "agente",
          conteudo:
            "Olá, Marina! Sim, fazemos clareamento a laser e com moldeira. Quer que eu verifique horários disponíveis?",
          enviadaEm: minutosAtras(115),
        },
        {
          id: "1-3",
          origem: "lead",
          conteudo: "Quero sim, tem algum horário essa semana?",
          enviadaEm: minutosAtras(90),
        },
      ],
    },
    {
      id: "2",
      leadNome: "Rafael Nunes",
      leadTelefone: "+55 21 98888-1122",
      status: "pausado",
      janela24hExpiraEm: horasNoFuturo(1.5),
      mensagens: [
        {
          id: "2-1",
          origem: "lead",
          conteudo: "Bom dia, gostaria de remarcar minha consulta.",
          enviadaEm: horasAtras(5),
        },
        {
          id: "2-2",
          origem: "agente",
          conteudo:
            "Bom dia, Rafael! Posso te ajudar com isso. Qual seria o novo dia de preferência?",
          enviadaEm: horasAtras(4.9),
        },
        {
          id: "2-3",
          origem: "lead",
          conteudo: "Na verdade prefiro falar com alguém, é sobre um caso específico.",
          enviadaEm: horasAtras(4),
        },
        {
          id: "2-4",
          origem: "clinica",
          conteudo: "Oi Rafael, aqui é a Dra. Ana. Pode me contar o que aconteceu?",
          enviadaEm: horasAtras(3.8),
        },
      ],
    },
    {
      id: "3",
      leadNome: "Juliana Alves",
      leadTelefone: "+55 11 97777-3344",
      status: "aguardando",
      janela24hExpiraEm: horasNoFuturo(18),
      mensagens: [
        {
          id: "3-1",
          origem: "agente",
          conteudo:
            "Oi Juliana! Vi que você demonstrou interesse em harmonização facial. Posso te passar mais detalhes?",
          enviadaEm: horasAtras(6),
        },
      ],
    },
    {
      id: "4",
      leadNome: "Pedro Menezes",
      leadTelefone: "+55 41 96666-7788",
      status: "respondendo",
      janela24hExpiraEm: horasNoFuturo(20),
      mensagens: [
        {
          id: "4-1",
          origem: "lead",
          conteudo: "Quanto custa uma limpeza de pele?",
          enviadaEm: horasAtras(1),
        },
        {
          id: "4-2",
          origem: "agente",
          conteudo: "A limpeza de pele profunda custa R$ 180. Quer que eu agende para você?",
          enviadaEm: minutosAtras(55),
        },
      ],
    },
    {
      id: "5",
      leadNome: "Camila Duarte",
      leadTelefone: "+55 11 95555-9900",
      status: "pausado",
      janela24hExpiraEm: horasNoFuturo(0.5),
      mensagens: [
        {
          id: "5-1",
          origem: "lead",
          conteudo: "Vocês atendem convênio odontológico?",
          enviadaEm: horasAtras(23),
        },
        {
          id: "5-2",
          origem: "clinica",
          conteudo: "Oi Camila! Atendemos alguns convênios sim, vou verificar se o seu está na lista.",
          enviadaEm: horasAtras(22.5),
        },
      ],
    },
  ];
}
