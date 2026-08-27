import { ConversasView } from "@/components/conversas/conversas-view";
import { getConversasMock } from "@/lib/mock-data/conversas";

export default function ConversasPage() {
  return <ConversasView conversasIniciais={getConversasMock()} />;
}
