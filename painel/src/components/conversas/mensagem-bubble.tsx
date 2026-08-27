import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Mensagem } from "@/lib/mock-data/conversas";

function formatarHorario(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function MensagemBubble({ mensagem }: { mensagem: Mensagem }) {
  const isLead = mensagem.origem === "lead";
  const isAgente = mensagem.origem === "agente";

  return (
    <div className={cn("flex", isLead ? "justify-start" : "justify-end")}>
      <div
        className={cn(
          "max-w-[75%] rounded-2xl px-4 py-2 text-sm",
          isLead && "bg-muted text-foreground",
          isAgente && "bg-brand-magenta/10 text-foreground",
          !isLead && !isAgente && "bg-brand-magenta text-brand-magenta-foreground",
        )}
      >
        {isAgente && (
          <div className="mb-1 flex items-center gap-1 text-xs font-medium text-brand-magenta">
            <Sparkles className="h-3 w-3" />
            Agente IA
          </div>
        )}
        <p>{mensagem.conteudo}</p>
        <p
          className={cn(
            "mt-1 text-right text-[10px]",
            isLead || isAgente ? "text-muted-foreground" : "text-brand-magenta-foreground/70",
          )}
        >
          {formatarHorario(mensagem.enviadaEm)}
        </p>
      </div>
    </div>
  );
}
