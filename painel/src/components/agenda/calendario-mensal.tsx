"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DiaCelula } from "./dia-celula";
import { DiaDetalheDialog } from "./dia-detalhe-dialog";
import { AgendamentoFormDialog } from "./agendamento-form-dialog";
import { ExcluirAgendamentoAlertDialog } from "./excluir-agendamento-alert-dialog";
import {
  agruparPorDia,
  formatarChaveDia,
  formatarMesParaApi,
  getDiasDaGrade,
} from "./calendario-utils";
import {
  atualizarAgendamento,
  criarAgendamento,
  fetchAgendamentos,
  type Agendamento,
  type AtualizarAgendamentoPayload,
  type CriarAgendamentoPayload,
} from "@/lib/api/agendamentos";
import { fetchLeads, type Lead } from "@/lib/api/leads";
import { fetchProfissionais, type Profissional } from "@/lib/api/profissionais";
import { SessaoExpiradaError } from "@/lib/api/sessao";

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function inicioDoMes(data: Date): Date {
  return new Date(data.getFullYear(), data.getMonth(), 1);
}

export function CalendarioMensal() {
  const router = useRouter();
  const [agendamentos, setAgendamentos] = useState<Agendamento[] | null>(null);
  const [erro, setErro] = useState(false);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [profissionais, setProfissionais] = useState<Profissional[]>([]);
  const [mesReferencia, setMesReferencia] = useState(() => inicioDoMes(new Date()));
  const [diaSelecionado, setDiaSelecionado] = useState<Date | null>(null);
  const [formAberto, setFormAberto] = useState(false);
  const [agendamentoEditando, setAgendamentoEditando] = useState<Agendamento | null>(null);
  const [dataInicialForm, setDataInicialForm] = useState<Date | null>(null);
  const [agendamentoExcluindo, setAgendamentoExcluindo] = useState<Agendamento | null>(null);

  const requisicaoAtualRef = useRef(0);

  const carregarMes = useCallback(
    (mes: Date) => {
      const idRequisicao = ++requisicaoAtualRef.current;
      setAgendamentos(null);
      setErro(false);
      fetchAgendamentos(formatarMesParaApi(mes))
        .then((dados) => {
          if (requisicaoAtualRef.current !== idRequisicao) return;
          setAgendamentos(dados);
        })
        .catch((err) => {
          if (requisicaoAtualRef.current !== idRequisicao) return;
          if (err instanceof SessaoExpiradaError) {
            router.push("/login");
            return;
          }
          setErro(true);
        });
    },
    [router],
  );

  useEffect(() => {
    carregarMes(mesReferencia);
  }, [mesReferencia, carregarMes]);

  useEffect(() => {
    fetchLeads()
      .then(setLeads)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
        }
      });
  }, [router]);

  useEffect(() => {
    fetchProfissionais()
      .then(setProfissionais)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
        }
      });
  }, [router]);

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

  function handleNovoAgendamento() {
    const dataBase = diaSelecionado ?? new Date();
    setDiaSelecionado(null);
    setAgendamentoEditando(null);
    setDataInicialForm(dataBase);
    setFormAberto(true);
  }

  function handleEditarAgendamento(agendamento: Agendamento) {
    setDiaSelecionado(null);
    setAgendamentoEditando(agendamento);
    setDataInicialForm(null);
    setFormAberto(true);
  }

  function handleFecharForm() {
    setFormAberto(false);
    setAgendamentoEditando(null);
    setDataInicialForm(null);
  }

  async function handleCriar(payload: CriarAgendamentoPayload) {
    try {
      await criarAgendamento(payload);
      toast.success("Agendamento criado");
      handleFecharForm();
      carregarMes(mesReferencia);
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível criar o agendamento");
    }
  }

  async function handleEditar(id: string, payload: AtualizarAgendamentoPayload) {
    try {
      await atualizarAgendamento(id, payload);
      toast.success("Agendamento atualizado");
      handleFecharForm();
      carregarMes(mesReferencia);
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar o agendamento");
    }
  }

  async function handleConfirmarExclusao() {
    if (!agendamentoExcluindo) return;
    try {
      await atualizarAgendamento(agendamentoExcluindo.id, { status: "cancelado" });
      toast.success("Agendamento excluído");
      setAgendamentoExcluindo(null);
      carregarMes(mesReferencia);
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível excluir o agendamento");
    }
  }

  if (erro) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Não foi possível carregar a agenda.
      </div>
    );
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
        onNovo={handleNovoAgendamento}
        onEditar={handleEditarAgendamento}
        onExcluir={(agendamento) => {
          setDiaSelecionado(null);
          setAgendamentoExcluindo(agendamento);
        }}
      />
      <AgendamentoFormDialog
        aberto={formAberto}
        agendamentoEditando={agendamentoEditando}
        dataInicial={dataInicialForm}
        leads={leads}
        profissionais={profissionais.filter((profissional) => profissional.ativo)}
        onFechar={handleFecharForm}
        onCriar={handleCriar}
        onEditar={handleEditar}
      />
      <ExcluirAgendamentoAlertDialog
        agendamento={agendamentoExcluindo}
        onCancelar={() => setAgendamentoExcluindo(null)}
        onConfirmar={handleConfirmarExclusao}
      />
    </div>
  );
}
