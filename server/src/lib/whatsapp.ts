import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { clinicas, conversas, leads } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";

const WHATSAPP_API_VERSION = "v21.0";

export function verificarAssinaturaWebhook(
  corpoRaw: Buffer,
  assinatura: string | undefined,
): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret || !assinatura) return false;

  const assinaturaEsperada =
    "sha256=" + crypto.createHmac("sha256", appSecret).update(corpoRaw).digest("hex");

  const bufferRecebido = Buffer.from(assinatura);
  const bufferEsperado = Buffer.from(assinaturaEsperada);

  if (bufferRecebido.length !== bufferEsperado.length) return false;

  return crypto.timingSafeEqual(bufferRecebido, bufferEsperado);
}

export async function encontrarOuCriarLead(
  tx: Tx,
  clinicaId: string,
  telefone: string,
): Promise<string> {
  const [leadExistente] = await tx
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), eq(leads.telefone, telefone)));

  if (leadExistente) return leadExistente.id;

  const [leadCriado] = await tx
    .insert(leads)
    .values({ clinicaId, telefone, origem: "whatsapp" })
    .returning({ id: leads.id });

  return leadCriado.id;
}

export class WhatsappEnvioError extends Error {}

function extrairMensagemErroMeta(corpo: unknown): string | null {
  if (
    corpo &&
    typeof corpo === "object" &&
    "error" in corpo &&
    corpo.error &&
    typeof corpo.error === "object" &&
    "message" in corpo.error &&
    typeof (corpo.error as Record<string, unknown>).message === "string"
  ) {
    return (corpo.error as Record<string, unknown>).message as string;
  }
  return null;
}

export async function enviarMensagemWhatsapp(
  clinicaId: string,
  telefone: string,
  texto: string,
): Promise<void> {
  await withClinicaContext(clinicaId, async (tx) => {
    const [clinica] = await tx
      .select({
        whatsappPhoneNumberId: clinicas.whatsappPhoneNumberId,
        whatsappAccessToken: clinicas.whatsappAccessToken,
      })
      .from(clinicas)
      .where(eq(clinicas.id, clinicaId));

    if (!clinica?.whatsappPhoneNumberId || !clinica.whatsappAccessToken) {
      throw new WhatsappEnvioError("WhatsApp não está configurado para esta clínica");
    }

    const resposta = await fetch(
      `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${clinica.whatsappPhoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clinica.whatsappAccessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: telefone,
          type: "text",
          text: { body: texto },
        }),
      },
    );

    if (!resposta.ok) {
      const corpo: unknown = await resposta.json().catch(() => null);
      const mensagemMeta = extrairMensagemErroMeta(corpo);
      throw new WhatsappEnvioError(
        mensagemMeta ?? `Falha ao enviar mensagem (status ${resposta.status})`,
      );
    }

    const leadId = await encontrarOuCriarLead(tx, clinicaId, telefone);

    await tx.insert(conversas).values({
      clinicaId,
      leadId,
      papel: "assistant",
      conteudo: texto,
    });
  });
}
