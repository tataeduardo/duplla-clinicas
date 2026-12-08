import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas, conversas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { encontrarOuCriarLead, verificarAssinaturaWebhook } from "../lib/whatsapp.js";
import { processarMensagemAgente } from "../lib/agente.js";

export const webhookRouter = Router();

const CODIGO_VIOLACAO_UNICA = "23505";

interface MensagemWhatsapp {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
}

interface ChangeWhatsapp {
  value: {
    metadata?: { phone_number_id?: string };
    messages?: MensagemWhatsapp[];
  };
}

interface PayloadWebhook {
  entry?: { changes?: ChangeWhatsapp[] }[];
}

interface ProcessamentoPendente {
  clinicaId: string;
  leadId: string;
  telefone: string;
}

webhookRouter.get("/", (req, res) => {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (verifyToken && mode === "subscribe" && token === verifyToken) {
    res.status(200).type("text/plain").send(challenge);
    return;
  }

  res.sendStatus(403);
});

webhookRouter.post("/", async (req, res, next) => {
  try {
    const assinatura = req.header("x-hub-signature-256");

    if (!req.rawBody || !verificarAssinaturaWebhook(req.rawBody, assinatura)) {
      res.sendStatus(401);
      return;
    }

    const payload = req.body as PayloadWebhook;
    const pendentes: ProcessamentoPendente[] = [];

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const phoneNumberId = change.value.metadata?.phone_number_id;
        const mensagens = change.value.messages ?? [];

        if (!phoneNumberId || mensagens.length === 0) continue;

        const [clinica] = await db
          .select({ id: clinicas.id })
          .from(clinicas)
          .where(eq(clinicas.whatsappPhoneNumberId, phoneNumberId))
          .limit(1);

        if (!clinica) continue;

        for (const mensagem of mensagens) {
          if (mensagem.type !== "text" || !mensagem.text) continue;

          const texto = mensagem.text.body;

          await withClinicaContext(clinica.id, async (tx) => {
            const leadId = await encontrarOuCriarLead(tx, clinica.id, mensagem.from);

            try {
              await tx.insert(conversas).values({
                clinicaId: clinica.id,
                leadId,
                papel: "user",
                conteudo: texto,
                whatsappMessageId: mensagem.id,
              });
              pendentes.push({ clinicaId: clinica.id, leadId, telefone: mensagem.from });
            } catch (err) {
              if ((err as { code?: string }).code !== CODIGO_VIOLACAO_UNICA) {
                throw err;
              }
              // mensagem duplicada (reentrega da Meta) - não reprocessa com a IA
            }
          });
        }
      }
    }

    res.sendStatus(200);

    for (const pendente of pendentes) {
      processarMensagemAgente(pendente.clinicaId, pendente.leadId, pendente.telefone).catch((err) => {
        console.error("erro ao processar mensagem do agente:", err);
      });
    }
  } catch (err) {
    next(err);
  }
});
