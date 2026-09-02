"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Lead } from "@/lib/api/leads";
import type { Profissional } from "@/lib/api/profissionais";
import type {
  Agendamento,
  AtualizarAgendamentoPayload,
  CriarAgendamentoPayload,
  StatusAgendamento,
} from "@/lib/api/agendamentos";

const STATUS_ITEMS: { value: StatusAgendamento; label: string }[] = [
  { value: "confirmado", label: "Confirmado" },
  { value: "cancelado", label: "Cancelado" },
  { value: "concluido", label: "Concluído" },
];

function paraDatetimeLocal(data: Date): string {
  const pad = (valor: number) => String(valor).padStart(2, "0");
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}T${pad(data.getHours())}:${pad(data.getMinutes())}`;
}

interface AgendamentoFormDialogProps {
  aberto: boolean;
  agendamentoEditando: Agendamento | null;
  dataInicial: Date | null;
  leads: Lead[];
  profissionais: Profissional[];
  onFechar: () => void;
  onCriar: (payload: CriarAgendamentoPayload) => Promise<void>;
  onEditar: (id: string, payload: AtualizarAgendamentoPayload) => Promise<void>;
}

export function AgendamentoFormDialog({
  aberto,
  agendamentoEditando,
  dataInicial,
  leads,
  profissionais,
  onFechar,
  onCriar,
  onEditar,
}: AgendamentoFormDialogProps) {
  const [dataHoraTexto, setDataHoraTexto] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [leadId, setLeadId] = useState("");
  const [modoNovoLead, setModoNovoLead] = useState(false);
  const [novoLeadNome, setNovoLeadNome] = useState("");
  const [novoLeadTelefone, setNovoLeadTelefone] = useState("");
  const [profissionalId, setProfissionalId] = useState("");
  const [status, setStatus] = useState<StatusAgendamento>("confirmado");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;

    setSalvando(false);

    if (agendamentoEditando) {
      setDataHoraTexto(paraDatetimeLocal(new Date(agendamentoEditando.dataHora)));
      setObservacoes(agendamentoEditando.observacoes ?? "");
      setLeadId(agendamentoEditando.leadId);
      setModoNovoLead(false);
      setNovoLeadNome("");
      setNovoLeadTelefone("");
      setProfissionalId(agendamentoEditando.profissionalId ?? "");
      setStatus(agendamentoEditando.status);
    } else {
      setDataHoraTexto(paraDatetimeLocal(dataInicial ?? new Date()));
      setObservacoes("");
      setLeadId("");
      setModoNovoLead(false);
      setNovoLeadNome("");
      setNovoLeadTelefone("");
      setProfissionalId("");
      setStatus("confirmado");
    }
  }, [aberto, agendamentoEditando, dataInicial]);

  async function handleSalvar() {
    const dataHoraIso = new Date(dataHoraTexto).toISOString();
    setSalvando(true);
    try {
      if (agendamentoEditando) {
        const payload: AtualizarAgendamentoPayload = {
          observacoes: observacoes.trim() || null,
          status,
        };
        if (dataHoraIso !== new Date(agendamentoEditando.dataHora).toISOString()) {
          payload.dataHora = dataHoraIso;
        }
        if (profissionalId !== (agendamentoEditando.profissionalId ?? "")) {
          payload.profissionalId = profissionalId;
        }
        await onEditar(agendamentoEditando.id, payload);
        return;
      }

      if (modoNovoLead) {
        await onCriar({
          leadNovo: { nome: novoLeadNome.trim(), telefone: novoLeadTelefone.trim() },
          profissionalId,
          dataHora: dataHoraIso,
          observacoes: observacoes.trim(),
        });
      } else {
        await onCriar({
          leadId,
          profissionalId,
          dataHora: dataHoraIso,
          observacoes: observacoes.trim(),
        });
      }
    } finally {
      setSalvando(false);
    }
  }

  const valido =
    dataHoraTexto.length > 0 &&
    (agendamentoEditando
      ? true
      : profissionalId.length > 0 &&
        (modoNovoLead
          ? novoLeadNome.trim().length > 0 && novoLeadTelefone.trim().length > 0
          : leadId.length > 0));

  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {agendamentoEditando ? "Editar agendamento" : "Novo agendamento"}
          </DialogTitle>
          <DialogDescription>
            {agendamentoEditando
              ? "Atualize os dados do agendamento."
              : "Escolha um lead já cadastrado ou cadastre um novo para este agendamento."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!agendamentoEditando && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Lead</Label>
                <button
                  type="button"
                  className="text-xs font-medium text-brand-magenta hover:underline"
                  onClick={() => setModoNovoLead((atual) => !atual)}
                >
                  {modoNovoLead ? "Escolher lead existente" : "Cadastrar novo lead"}
                </button>
              </div>
              {modoNovoLead ? (
                <div className="space-y-2">
                  <Input
                    value={novoLeadNome}
                    onChange={(event) => setNovoLeadNome(event.target.value)}
                    placeholder="Nome do lead"
                    aria-label="Nome do novo lead"
                  />
                  <Input
                    value={novoLeadTelefone}
                    onChange={(event) => setNovoLeadTelefone(event.target.value)}
                    placeholder="Telefone (com DDD)"
                    aria-label="Telefone do novo lead"
                  />
                </div>
              ) : (
                <Select
                  items={leads.map((lead) => ({
                    value: lead.id,
                    label: lead.nome ? `${lead.nome} — ${lead.telefone}` : lead.telefone,
                  }))}
                  value={leadId}
                  onValueChange={(value) => setLeadId(value ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione um lead" />
                  </SelectTrigger>
                  <SelectContent>
                    {leads.map((lead) => (
                      <SelectItem key={lead.id} value={lead.id}>
                        {lead.nome ? `${lead.nome} — ${lead.telefone}` : lead.telefone}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="profissional">Profissional</Label>
            <Select
              items={profissionais.map((profissional) => ({
                value: profissional.id,
                label: `${profissional.nome} — ${profissional.especialidade}`,
              }))}
              value={profissionalId}
              onValueChange={(value) => setProfissionalId(value ?? "")}
            >
              <SelectTrigger id="profissional" className="w-full">
                <SelectValue placeholder="Selecione um profissional" />
              </SelectTrigger>
              <SelectContent>
                {profissionais.map((profissional) => (
                  <SelectItem key={profissional.id} value={profissional.id}>
                    {profissional.nome} — {profissional.especialidade}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {profissionais.length === 0 && !agendamentoEditando && (
              <p className="text-xs text-muted-foreground">
                Nenhum profissional cadastrado. Cadastre um profissional em Configurações para
                criar agendamentos.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-hora">Data e hora</Label>
            <Input
              id="data-hora"
              type="datetime-local"
              value={dataHoraTexto}
              onChange={(event) => setDataHoraTexto(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="observacoes">Observações</Label>
            <Textarea
              id="observacoes"
              value={observacoes}
              onChange={(event) => setObservacoes(event.target.value)}
              placeholder="Ex.: primeira consulta, trazer exames anteriores"
              rows={3}
            />
          </div>
          {agendamentoEditando && (
            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                items={STATUS_ITEMS}
                value={status}
                onValueChange={(value) => value && setStatus(value as StatusAgendamento)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={handleSalvar} disabled={!valido || salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
