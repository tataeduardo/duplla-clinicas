export const SESSION_COOKIE_NAME = "duplla_session";

const PLACEHOLDER_SECRET = "troque_por_um_valor_aleatorio_longo";

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET não configurada");
  }
  if (process.env.NODE_ENV === "production") {
    if (secret === PLACEHOLDER_SECRET) {
      throw new Error("JWT_SECRET ainda está com o valor de exemplo — troque antes de rodar em produção.");
    }
    if (secret.length < 32) {
      throw new Error("JWT_SECRET é curta demais para produção (mínimo 32 caracteres).");
    }
  }
  return secret;
}
