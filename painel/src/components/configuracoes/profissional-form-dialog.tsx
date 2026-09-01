"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  AtualizarProfissionalPayload,
  Profissional,
  SalvarProfissionalPayload,
} from "@/lib/api/profissionais";

const DIAS_SEMANA = [
  { value: "0", label: "Domingo" },
  { value: "1", label: "Segunda" },
  { value: "2", label: "Terça" },
  { value: "3", label: "Quarta" },
  { value: "4", label: "Quinta" },
  { value: "5", label: "Sexta" },
  { value: "6", label: "Sábado" },
];

interface BlocoFormulario {
  diaSemana: string;
  horaInicio: string;
  horaFim: string;
}

interface ProfissionalFormDialogProps {
  aberto: boolean;
  profissionalEditando: Profissional | null;
  onFechar: () => void;
  onCriar: (payload: SalvarProfissionalPayload) => Promise<void>;
  onEditar: (id: string, payload: AtualizarProfissionalPayload) => Promise<void>;
}

export function ProfissionalFormDialog({
  aberto,
  profissionalEditando,
  onFechar,
  onCriar,
  onEditar,
}: ProfissionalFormDialogProps) {
  const [nome, setNome] = useState("");
  const [especialidade, setEspecialidade] = useState("");
  const [blocos, setBlocos] = useState<BlocoFormulario[]>([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setSalvando(false);

    if (profissionalEditando) {
      setNome(profissionalEditando.nome);
      setEspecialidade(profissionalEditando.especialidade);
      setBlocos(
        profissionalEditando.disponibilidade.map((bloco) => ({
          diaSemana: String(bloco.diaSemana),
          horaInicio: bloco.horaInicio,
          horaFim: bloco.horaFim,
        })),
      );
    } else {
      setNome("");
      setEspecialidade("");
      setBlocos([]);
    }
  }, [aberto, profissionalEditando]);

  function handleAdicionarBloco() {
    setBlocos((atual) => [...atual, { diaSemana: "1", horaInicio: "09:00", horaFim: "18:00" }]);
  }

  function handleRemoverBloco(indice: number) {
    setBlocos((atual) => atual.filter((_, i) => i !== indice));
  }

  function handleAlterarBloco(indice: number, campo: keyof BlocoFormulario, valor: string) {
    setBlocos((atual) =>
      atual.map((bloco, i) => (i === indice ? { ...bloco, [campo]: valor } : bloco)),
    );
  }

  async function handleSalvar() {
    const disponibilidade = blocos.map((bloco) => ({
      diaSemana: Number(bloco.diaSemana),
      horaInicio: bloco.horaInicio,
      horaFim: bloco.horaFim,
    }));

    setSalvando(true);
    try {
      if (profissionalEditando) {
        await onEditar(profissionalEditando.id, {
          nome: nome.trim(),
          especialidade: especialidade.trim(),
          disponibilidade,
        });
      } else {
        await onCriar({
          nome: nome.trim(),
          especialidade: especialidade.trim(),
          disponibilidade,
        });
      }
    } finally {
      setSalvando(false);
    }
  }

  const valido =
    nome.trim().length > 0 &&
    especialidade.trim().length > 0 &&
    blocos.every(
      (bloco) => bloco.horaInicio && bloco.horaFim && bloco.horaFim > bloco.horaInicio,
    );

  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {profissionalEditando ? "Editar profissional" : "Novo profissional"}
          </DialogTitle>
          <DialogDescription>
            Cadastre o profissional e os horários em que atende.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nome-profissional">Nome</Label>
            <Input
              id="nome-profissional"
              value={nome}
              onChange={(event) => setNome(event.target.value)}
              placeholder="Ex.: Dr. João Silva"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="especialidade-profissional">Especialidade</Label>
            <Input
              id="especialidade-profissional"
              value={especialidade}
              onChange={(event) => setEspecialidade(event.target.value)}
              placeholder="Ex.: Ortodontia"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Horários de atendimento</Label>
              <Button variant="outline" size="sm" onClick={handleAdicionarBloco}>
                <Plus className="h-4 w-4" />
                Adicionar horário
              </Button>
            </div>
            {blocos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum horário adicionado.</p>
            ) : (
              <div className="space-y-2">
                {blocos.map((bloco, indice) => (
                  <div key={indice} className="flex items-center gap-2">
                    <Select
                      items={DIAS_SEMANA}
                      value={bloco.diaSemana}
                      onValueChange={(valor) =>
                        valor && handleAlterarBloco(indice, "diaSemana", valor)
                      }
                    >
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DIAS_SEMANA.map((dia) => (
                          <SelectItem key={dia.value} value={dia.value}>
                            {dia.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="time"
                      value={bloco.horaInicio}
                      onChange={(event) =>
                        handleAlterarBloco(indice, "horaInicio", event.target.value)
                      }
                      className="w-28"
                      aria-label={`Início do horário ${indice + 1}`}
                    />
                    <span className="text-sm text-muted-foreground">até</span>
                    <Input
                      type="time"
                      value={bloco.horaFim}
                      onChange={(event) =>
                        handleAlterarBloco(indice, "horaFim", event.target.value)
                      }
                      className="w-28"
                      aria-label={`Fim do horário ${indice + 1}`}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoverBloco(indice)}
                      aria-label="Remover horário"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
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
