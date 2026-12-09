import { cn } from "@/lib/utils";
import type { ConversaStatus } from "@/lib/api/conversas";

const STATUS_LABEL: Record<ConversaStatus, string> = {
  ativo: "Ativo",
  pausado: "Pausado",
};

const STATUS_CLASSNAME: Record<ConversaStatus, string> = {
  ativo: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  pausado: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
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
