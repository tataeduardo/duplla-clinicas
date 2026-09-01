"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ItemConhecimentoCard } from "./item-conhecimento-card";
import { ItemConhecimentoFormDialog } from "./item-conhecimento-form-dialog";
import { ExcluirItemAlertDialog } from "./excluir-item-alert-dialog";
import {
  atualizarItemConhecimento,
  criarItemConhecimento,
  excluirItemConhecimento,
  fetchItensConhecimento,
  type ItemConhecimento,
  type SalvarItemConhecimentoPayload,
} from "@/lib/api/base-conhecimento";
import { SessaoExpiradaError } from "@/lib/api/sessao";

export function BaseConhecimentoView() {
  const router = useRouter();
  const [itens, setItens] = useState<ItemConhecimento[] | null>(null);
  const [erro, setErro] = useState(false);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [itemEditando, setItemEditando] = useState<ItemConhecimento | null>(null);
  const [itemExcluindo, setItemExcluindo] = useState<ItemConhecimento | null>(null);

  const carregarItens = useCallback(() => {
    setErro(false);
    fetchItensConhecimento()
      .then(setItens)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
      });
  }, [router]);

  useEffect(() => {
    carregarItens();
  }, [carregarItens]);

  function handleNovoItem() {
    setItemEditando(null);
    setDialogAberto(true);
  }

  function handleEditarItem(item: ItemConhecimento) {
    setItemEditando(item);
    setDialogAberto(true);
  }

  async function handleSalvar(dados: SalvarItemConhecimentoPayload) {
    try {
      if (itemEditando) {
        await atualizarItemConhecimento(itemEditando.id, dados);
        toast.success("Item atualizado");
      } else {
        await criarItemConhecimento(dados);
        toast.success("Item adicionado");
      }
      setDialogAberto(false);
      setItemEditando(null);
      carregarItens();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(
        itemEditando ? "Não foi possível atualizar o item" : "Não foi possível criar o item",
      );
    }
  }

  async function handleConfirmarExclusao() {
    if (!itemExcluindo) return;
    try {
      await excluirItemConhecimento(itemExcluindo.id);
      toast.success("Item excluído");
      setItemExcluindo(null);
      carregarItens();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível excluir o item");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Base de Conhecimento</h1>
          <p className="text-sm text-muted-foreground">
            Conteúdo que o agente de IA usa para responder sobre a clínica
          </p>
        </div>
        <Button onClick={handleNovoItem}>
          <Plus className="h-4 w-4" />
          Novo item
        </Button>
      </div>

      {erro ? (
        <div className="flex h-64 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
          Não foi possível carregar a base de conhecimento.
        </div>
      ) : !itens ? (
        <div className="flex h-64 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
          Carregando...
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {itens.map((item) => (
            <ItemConhecimentoCard
              key={item.id}
              item={item}
              onEditar={() => handleEditarItem(item)}
              onExcluir={() => setItemExcluindo(item)}
            />
          ))}
        </div>
      )}

      <ItemConhecimentoFormDialog
        aberto={dialogAberto}
        itemEditando={itemEditando}
        onFechar={() => {
          setDialogAberto(false);
          setItemEditando(null);
        }}
        onSalvar={handleSalvar}
      />

      <ExcluirItemAlertDialog
        item={itemExcluindo}
        onCancelar={() => setItemExcluindo(null)}
        onConfirmar={handleConfirmarExclusao}
      />
    </div>
  );
}
