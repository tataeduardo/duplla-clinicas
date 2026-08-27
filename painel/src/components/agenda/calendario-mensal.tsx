"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DiaCelula } from "./dia-celula";
import { DiaDetalheDialog } from "./dia-detalhe-dialog";
import { agruparPorDia, formatarChaveDia, getDiasDaGrade } from "./calendario-utils";
import { getAgendamentosMock, type Agendamento } from "@/lib/mock-data/agendamentos";

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function inicioDoMes(data: Date): Date {
  return new Date(data.getFullYear(), data.getMonth(), 1);
}

export function CalendarioMensal() {
  const [agendamentos, setAgendamentos] = useState<Agendamento[] | null>(null);
  const [mesReferencia, setMesReferencia] = useState(() => inicioDoMes(new Date()));
  const [diaSelecionado, setDiaSelecionado] = useState<Date | null>(null);

  useEffect(() => {
    setAgendamentos(getAgendamentosMock());
  }, []);

  const diasDaGrade = useMemo(() => getDiasDaGrade(mesReferencia), [mesReferencia]);
  const agendamentosPorDia = useMemo(
    () => agruparPorDia(agendamentos ?? []),
    [agendamentos],
  );

  function irParaMesAnterior() {
    setMesReferencia((atual) => new Date(atual.getFullYear(), atual.getMonth() - 1, 1));
  }

  function irParaProximoMes() {
    setMesReferencia((atual) => new Date(atual.getFullYear(), atual.getMonth() + 1, 1));
  }

  function irParaHoje() {
    setMesReferencia(inicioDoMes(new Date()));
  }

  if (!agendamentos) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando agenda...
      </div>
    );
  }

  const agendamentosDoDiaSelecionado = diaSelecionado
    ? (agendamentosPorDia.get(formatarChaveDia(diaSelecionado)) ?? [])
    : [];

  return (
    <div className="rounded-lg border bg-background">
      <div className="flex items-center justify-between border-b p-4">
        <h2 className="text-lg font-semibold capitalize">
          {mesReferencia.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
        </h2>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={irParaHoje}>
            Hoje
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={irParaMesAnterior}
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={irParaProximoMes}
            aria-label="Próximo mês"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-l border-t">
        {DIAS_SEMANA.map((dia) => (
          <div
            key={dia}
            className="border-b border-r bg-muted/30 p-2 text-center text-xs font-medium text-muted-foreground"
          >
            {dia}
          </div>
        ))}
        {diasDaGrade.map((dia) => (
          <DiaCelula
            key={dia.toISOString()}
            data={dia}
            mesReferencia={mesReferencia}
            agendamentosDoDia={agendamentosPorDia.get(formatarChaveDia(dia)) ?? []}
            onAbrirDetalhe={setDiaSelecionado}
          />
        ))}
      </div>
      <DiaDetalheDialog
        data={diaSelecionado}
        agendamentos={agendamentosDoDiaSelecionado}
        onFechar={() => setDiaSelecionado(null)}
      />
    </div>
  );
}
