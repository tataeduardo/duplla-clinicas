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
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";

interface ItemConhecimentoFormDialogProps {
  aberto: boolean;
  itemEditando: ItemConhecimento | null;
  onFechar: () => void;
  onSalvar: (dados: { titulo: string; conteudo: string; tags: string[] }) => void;
}

export function ItemConhecimentoFormDialog({
  aberto,
  itemEditando,
  onFechar,
  onSalvar,
}: ItemConhecimentoFormDialogProps) {
  const [titulo, setTitulo] = useState("");
  const [conteudo, setConteudo] = useState("");
  const [tagsTexto, setTagsTexto] = useState("");

  useEffect(() => {
    if (aberto) {
      setTitulo(itemEditando?.titulo ?? "");
      setConteudo(itemEditando?.conteudo ?? "");
      setTagsTexto(itemEditando?.tags.join(", ") ?? "");
    }
  }, [aberto, itemEditando]);

  function handleSalvar() {
    const tags = Array.from(
      new Set(
        tagsTexto
          .split(",")
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0),
      ),
    );
    onSalvar({ titulo: titulo.trim(), conteudo: conteudo.trim(), tags });
  }

  const valido = titulo.trim().length > 0 && conteudo.trim().length > 0;

  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{itemEditando ? "Editar item" : "Novo item"}</DialogTitle>
          <DialogDescription>
            Esse conteúdo alimenta as respostas do agente de IA sobre a clínica.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="titulo">Título</Label>
            <Input
              id="titulo"
              value={titulo}
              onChange={(event) => setTitulo(event.target.value)}
              placeholder="Ex.: Política de cancelamento"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="conteudo">Conteúdo</Label>
            <Textarea
              id="conteudo"
              value={conteudo}
              onChange={(event) => setConteudo(event.target.value)}
              placeholder="Descreva o serviço, preço ou política em texto livre"
              rows={4}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tags">Tags (separadas por vírgula)</Label>
            <Input
              id="tags"
              value={tagsTexto}
              onChange={(event) => setTagsTexto(event.target.value)}
              placeholder="Ex.: serviço, preço, odontologia"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={handleSalvar} disabled={!valido}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
