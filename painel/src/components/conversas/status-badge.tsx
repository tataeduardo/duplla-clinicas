import { cn } from "@/lib/utils";
import type { ConversaStatus } from "@/lib/mock-data/conversas";

const STATUS_LABEL: Record<ConversaStatus, string> = {
  respondendo: "Respondendo",
  pausado: "Pausado",
  aguardando: "Aguardando",
};

const STATUS_CLASSNAME: Record<ConversaStatus, string> = {
  respondendo:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  pausado: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
  aguardando: "bg-muted text-muted-foreground",
};

export function StatusBadge({ status }: { status: ConversaStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        STATUS_CLASSNAME[status],
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}
