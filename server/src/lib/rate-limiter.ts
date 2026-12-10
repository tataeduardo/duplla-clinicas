const janelas = new Map<string, number[]>();

export function permitir(chave: string, maxPorJanela: number, janelaMs: number): boolean {
  const agora = Date.now();
  const timestamps = (janelas.get(chave) ?? []).filter((t) => agora - t < janelaMs);

  if (timestamps.length >= maxPorJanela) {
    janelas.set(chave, timestamps);
    return false;
  }

  timestamps.push(agora);
  janelas.set(chave, timestamps);
  return true;
}
