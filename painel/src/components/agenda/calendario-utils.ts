import type { Agendamento } from "@/lib/api/agendamentos";

export function getDiasDaGrade(mesReferencia: Date): Date[] {
  const ano = mesReferencia.getFullYear();
  const mes = mesReferencia.getMonth();
  const primeiroDiaMes = new Date(ano, mes, 1);
  const diaSemanaInicio = primeiroDiaMes.getDay();
  const inicioGrade = new Date(ano, mes, 1 - diaSemanaInicio);

  return Array.from({ length: 42 }, (_, indice) => {
    const dia = new Date(inicioGrade);
    dia.setDate(inicioGrade.getDate() + indice);
    return dia;
  });
}

export function formatarChaveDia(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function formatarMesParaApi(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  return `${ano}-${mes}`;
}

export function formatarHorario(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function agruparPorDia(agendamentos: Agendamento[]): Map<string, Agendamento[]> {
  const grupos = new Map<string, Agendamento[]>();
  for (const agendamento of agendamentos) {
    const chave = formatarChaveDia(new Date(agendamento.dataHora));
    const lista = grupos.get(chave) ?? [];
    lista.push(agendamento);
    grupos.set(chave, lista);
  }
  for (const lista of grupos.values()) {
    lista.sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  }
  return grupos;
}
