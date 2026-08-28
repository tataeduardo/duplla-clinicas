"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ItemConhecimentoCard } from "./item-conhecimento-card";
import { ItemConhecimentoFormDialog } from "./item-conhecimento-form-dialog";
import { ExcluirItemAlertDialog } from "./excluir-item-alert-dialog";
import {
  ITENS_CONHECIMENTO_INICIAIS,
  type ItemConhecimento,
} from "@/lib/mock-data/base-conhecimento";

export function BaseConhecimentoView() {
  const [itens, setItens] = useState(ITENS_CONHECIMENTO_INICIAIS);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [itemEditando, setItemEditando] = useState<ItemConhecimento | null>(null);
  const [itemExcluindo, setItemExcluindo] = useState<ItemConhecimento | null>(null);

  function handleNovoItem() {
    setItemEditando(null);
    setDialogAberto(true);
  }

  function handleEditarItem(item: ItemConhecimento) {
    setItemEditando(item);
    setDialogAberto(true);
  }

  function handleSalvar(dados: { titulo: string; conteudo: string; tags: string[] }) {
    if (itemEditando) {
      setItens((atual) =>
        atual.map((item) => (item.id === itemEditando.id ? { ...item, ...dados } : item)),
      );
      toast.success("Item atualizado");
    } else {
      setItens((atual) => [...atual, { id: crypto.randomUUID(), ...dados }]);
      toast.success("Item adicionado");
    }
    setDialogAberto(false);
    setItemEditando(null);
  }

  function handleConfirmarExclusao() {
    if (!itemExcluindo) return;
    setItens((atual) => atual.filter((item) => item.id !== itemExcluindo.id));
    toast.success("Item excluído");
    setItemExcluindo(null);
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
