export interface ItemConhecimento {
  id: string;
  titulo: string;
  conteudo: string;
  tags: string[];
}

export const ITENS_CONHECIMENTO_INICIAIS: ItemConhecimento[] = [
  {
    id: "1",
    titulo: "Horário de atendimento",
    conteudo:
      "Atendemos de segunda a sexta, das 9h às 18h, e aos sábados das 9h às 13h.",
    tags: ["horário", "geral"],
  },
  {
    id: "2",
    titulo: "Clareamento dental",
    conteudo:
      "Oferecemos clareamento a laser (R$ 450) e com moldeira (R$ 280). Duração média de 1h.",
    tags: ["serviço", "preço", "odontologia"],
  },
  {
    id: "3",
    titulo: "Política de cancelamento",
    conteudo:
      "Cancelamentos devem ser feitos com pelo menos 24h de antecedência, sem custo. Cancelamentos de última hora podem gerar cobrança de 50% do valor da consulta.",
    tags: ["política", "cancelamento"],
  },
  {
    id: "4",
    titulo: "Harmonização facial",
    conteudo:
      "Procedimento de harmonização facial com ácido hialurônico, a partir de R$ 800 por região tratada.",
    tags: ["serviço", "preço", "estética"],
  },
];
