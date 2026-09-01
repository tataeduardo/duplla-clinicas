"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  atualizarProfissional,
  criarProfissional,
  fetchProfissionais,
  type AtualizarProfissionalPayload,
  type Profissional,
  type SalvarProfissionalPayload,
} from "@/lib/api/profissionais";
import { SessaoExpiradaError } from "@/lib/api/sessao";
import { ProfissionalFormDialog } from "./profissional-form-dialog";

const DIAS_ABREVIADOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function formatarDisponibilidade(profissional: Profissional): string {
  if (profissional.disponibilidade.length === 0) return "Sem horários cadastrados";
  return profissional.disponibilidade
    .map((bloco) => `${DIAS_ABREVIADOS[bloco.diaSemana]} ${bloco.horaInicio}–${bloco.horaFim}`)
    .join(", ");
}

export function ProfissionaisCard() {
  const router = useRouter();
  const [profissionais, setProfissionais] = useState<Profissional[] | null>(null);
  const [erro, setErro] = useState(false);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [profissionalEditando, setProfissionalEditando] = useState<Profissional | null>(null);

  const carregarProfissionais = useCallback(() => {
    setErro(false);
    fetchProfissionais()
      .then(setProfissionais)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
      });
  }, [router]);

  useEffect(() => {
    carregarProfissionais();
  }, [carregarProfissionais]);

  function handleNovo() {
    setProfissionalEditando(null);
    setDialogAberto(true);
  }

  function handleEditar(profissional: Profissional) {
    setProfissionalEditando(profissional);
    setDialogAberto(true);
  }

  async function handleCriar(payload: SalvarProfissionalPayload) {
    try {
      await criarProfissional(payload);
      toast.success("Profissional adicionado");
      setDialogAberto(false);
      setProfissionalEditando(null);
      carregarProfissionais();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível criar o profissional");
    }
  }

  async function handleEditarSalvar(id: string, payload: AtualizarProfissionalPayload) {
    try {
      await atualizarProfissional(id, payload);
      toast.success("Profissional atualizado");
      setDialogAberto(false);
      setProfissionalEditando(null);
      carregarProfissionais();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível atualizar o profissional");
    }
  }

  async function handleAlternarAtivo(profissional: Profissional) {
    try {
      await atualizarProfissional(profissional.id, { ativo: !profissional.ativo });
      toast.success(profissional.ativo ? "Profissional desativado" : "Profissional reativado");
      carregarProfissionais();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível atualizar o profissional");
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Profissionais</CardTitle>
        <Button size="sm" onClick={handleNovo}>
          <Plus className="h-4 w-4" />
          Novo profissional
        </Button>
      </CardHeader>
      <CardContent>
        {erro ? (
          <p className="text-sm text-muted-foreground">
            Não foi possível carregar os profissionais.
          </p>
        ) : !profissionais ? (
          <p className="text-sm text-muted-foreground">Carregando...</p>
        ) : profissionais.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum profissional cadastrado ainda.</p>
        ) : (
          <div className="space-y-2">
            {profissionais.map((profissional) => (
              <div
                key={profissional.id}
                className="flex items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{profissional.nome}</p>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                        profissional.ativo
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {profissional.ativo ? "Ativo" : "Inativo"}
                    </span>
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {profissional.especialidade}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatarDisponibilidade(profissional)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleEditar(profissional)}
                    aria-label="Editar profissional"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleAlternarAtivo(profissional)}
                    aria-label={
                      profissional.ativo ? "Desativar profissional" : "Reativar profissional"
                    }
                  >
                    <Power className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ProfissionalFormDialog
        aberto={dialogAberto}
        profissionalEditando={profissionalEditando}
        onFechar={() => {
          setDialogAberto(false);
          setProfissionalEditando(null);
        }}
        onCriar={handleCriar}
        onEditar={handleEditarSalvar}
      />
    </Card>
  );
}
