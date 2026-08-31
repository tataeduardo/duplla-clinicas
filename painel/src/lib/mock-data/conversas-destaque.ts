import { getConversasMock, type Conversa } from "./conversas";

export function getConversasDestaqueDashboard(limite = 4): Conversa[] {
  const conversas = getConversasMock();
  const statusPeso: Record<Conversa["status"], number> = {
    pausado: 0,
    respondendo: 1,
    aguardando: 2,
  };

  return [...conversas]
    .sort((a, b) => {
      const pesoA = statusPeso[a.status];
      const pesoB = statusPeso[b.status];
      if (pesoA !== pesoB) return pesoA - pesoB;

      const ultimaA = a.mensagens[a.mensagens.length - 1]?.enviadaEm ?? "";
      const ultimaB = b.mensagens[b.mensagens.length - 1]?.enviadaEm ?? "";
      return ultimaB.localeCompare(ultimaA);
    })
    .slice(0, limite);
}
