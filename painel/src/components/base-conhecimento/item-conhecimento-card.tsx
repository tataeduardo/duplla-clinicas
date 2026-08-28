import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";

interface ItemConhecimentoCardProps {
  item: ItemConhecimento;
  onEditar: () => void;
  onExcluir: () => void;
}

export function ItemConhecimentoCard({ item, onEditar, onExcluir }: ItemConhecimentoCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between">
        <CardTitle className="text-base">{item.titulo}</CardTitle>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={onEditar} aria-label="Editar item">
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onExcluir} aria-label="Excluir item">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{item.conteudo}</p>
        <div className="flex flex-wrap gap-1">
          {item.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-brand-magenta/10 px-2 py-0.5 text-xs font-medium text-brand-magenta"
            >
              {tag}
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
