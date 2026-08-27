export interface Agendamento {
  id: string;
  leadNome: string;
  servico: string;
  dataHora: string;
}

function dataRelativa(diasOffset: number, hora: number, minuto = 0): string {
  const base = new Date();
  base.setDate(base.getDate() + diasOffset);
  base.setHours(hora, minuto, 0, 0);
  return base.toISOString();
}

export function getAgendamentosMock(): Agendamento[] {
  return [
    {
      id: "1",
      leadNome: "Marina Costa",
      servico: "Clareamento dental",
      dataHora: dataRelativa(-2, 14),
    },
    {
      id: "2",
      leadNome: "Rafael Nunes",
      servico: "Avaliação odontológica",
      dataHora: dataRelativa(0, 9),
    },
    {
      id: "3",
      leadNome: "Juliana Alves",
      servico: "Harmonização facial",
      dataHora: dataRelativa(0, 15, 30),
    },
    {
      id: "4",
      leadNome: "Pedro Menezes",
      servico: "Limpeza de pele",
      dataHora: dataRelativa(1, 10),
    },
    {
      id: "5",
      leadNome: "Camila Duarte",
      servico: "Consulta de retorno",
      dataHora: dataRelativa(3, 11),
    },
    {
      id: "6",
      leadNome: "Bruno Ferreira",
      servico: "Extração de siso",
      dataHora: dataRelativa(3, 16),
    },
    {
      id: "7",
      leadNome: "Larissa Prado",
      servico: "Botox",
      dataHora: dataRelativa(5, 13),
    },
    {
      id: "8",
      leadNome: "Diego Martins",
      servico: "Canal",
      dataHora: dataRelativa(10, 9, 30),
    },
    {
      id: "9",
      leadNome: "Ana Beatriz",
      servico: "Implante",
      dataHora: dataRelativa(10, 14),
    },
    {
      id: "10",
      leadNome: "Felipe Rocha",
      servico: "Preenchimento labial",
      dataHora: dataRelativa(35, 10),
    },
  ];
}
