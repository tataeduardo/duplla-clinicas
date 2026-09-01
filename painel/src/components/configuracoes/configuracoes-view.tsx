"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { HorarioDiaRow } from "./horario-dia-row";
import { ProfissionaisCard } from "./profissionais-card";
import {
  CONFIGURACOES_INICIAIS,
  type ConfiguracoesClinica,
  type HorarioDia,
} from "@/lib/mock-data/configuracoes";

const TIPOS = [
  { value: "odontologica", label: "Odontológica" },
  { value: "estetica", label: "Estética" },
  { value: "outro", label: "Outro" },
];

export function ConfiguracoesView() {
  const [config, setConfig] = useState<ConfiguracoesClinica>(CONFIGURACOES_INICIAIS);

  function handleAlterarHorario(horarioAtualizado: HorarioDia) {
    setConfig((atual) => ({
      ...atual,
      horarioFuncionamento: atual.horarioFuncionamento.map((horario) =>
        horario.dia === horarioAtualizado.dia ? horarioAtualizado : horario,
      ),
    }));
  }

  function handleSalvar() {
    toast.success("Configurações salvas");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Configurações</h1>
        <p className="text-sm text-muted-foreground">
          Dados da clínica e comportamento do agente de IA
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dados da clínica</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="nome">Nome da clínica</Label>
              <Input
                id="nome"
                value={config.nome}
                onChange={(event) =>
                  setConfig((atual) => ({ ...atual, nome: event.target.value }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tipo">Tipo</Label>
              <Select
                items={TIPOS}
                value={config.tipo}
                onValueChange={(tipo) =>
                  tipo &&
                  setConfig((atual) => ({
                    ...atual,
                    tipo: tipo as ConfiguracoesClinica["tipo"],
                  }))
                }
              >
                <SelectTrigger id="tipo" className="w-full">
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS.map((tipo) => (
                    <SelectItem key={tipo.value} value={tipo.value}>
                      {tipo.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="whatsapp">Número de WhatsApp conectado</Label>
            <div className="flex items-center gap-2">
              <Input id="whatsapp" value={config.telefoneWhatsapp} readOnly />
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                Conectado
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tom de voz do agente</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="tomDeVoz">Prompt do agente</Label>
          <Textarea
            id="tomDeVoz"
            value={config.tomDeVoz}
            onChange={(event) =>
              setConfig((atual) => ({ ...atual, tomDeVoz: event.target.value }))
            }
            rows={4}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Regras de agendamento</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="duracao">Duração padrão da consulta (minutos)</Label>
            <Input
              id="duracao"
              type="number"
              min={0}
              value={config.duracaoPadraoMinutos}
              onChange={(event) =>
                setConfig((atual) => ({
                  ...atual,
                  duracaoPadraoMinutos: Number(event.target.value),
                }))
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="antecedencia">Antecedência mínima para agendar (horas)</Label>
            <Input
              id="antecedencia"
              type="number"
              min={0}
              value={config.antecedenciaMinimaHoras}
              onChange={(event) =>
                setConfig((atual) => ({
                  ...atual,
                  antecedenciaMinimaHoras: Number(event.target.value),
                }))
              }
            />
          </div>
        </CardContent>
      </Card>

      <ProfissionaisCard />

      <Card>
        <CardHeader>
          <CardTitle>Horário de funcionamento</CardTitle>
        </CardHeader>
        <CardContent>
          {config.horarioFuncionamento.map((horario) => (
            <HorarioDiaRow key={horario.dia} horario={horario} onAlterar={handleAlterarHorario} />
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSalvar}>Salvar alterações</Button>
      </div>
    </div>
  );
}
