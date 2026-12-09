import { Router } from "express";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { conversas, leads } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";
import { enviarMensagemWhatsapp, WhatsappEnvioError } from "../lib/whatsapp.js";

export const conversasRouter = Router();

const JANELA_24H_MS = 24 * 60 * 60 * 1000;

interface LinhaUltimaMensagem {
  [key: string]: unknown;
  lead_id: string;
  conteudo: string;
  created_at: Date;
}

interface ResumoConversa {
  leadId: string;
  nome: string | null;
  telefone: string;
  status: "ativo" | "pausado";
  ultimaMensagem: { conteudo: string; enviadaEm: string } | null;
  janela24hExpiraEm: string | null;
}

async function listarResumos(tx: Tx, clinicaId: string): Promise<ResumoConversa[]> {
  const todosLeads = await tx
    .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone, agentePausado: leads.agentePausado })
    .from(leads)
    .where(eq(leads.clinicaId, clinicaId));

  const ultimasGeral = await tx.execute<LinhaUltimaMensagem>(sql`
    SELECT DISTINCT ON (lead_id) lead_id, conteudo, created_at
    FROM conversas
    WHERE clinica_id = ${clinicaId}
    ORDER BY lead_id, created_at DESC
  `);

  const ultimasDoLead = await tx.execute<{ [key: string]: unknown; lead_id: string; created_at: Date }>(sql`
    SELECT DISTINCT ON (lead_id) lead_id, created_at
    FROM conversas
    WHERE clinica_id = ${clinicaId} AND papel = 'user'
    ORDER BY lead_id, created_at DESC
  `);

  const mapaUltimaGeral = new Map(
    ultimasGeral.rows.map((r) => [r.lead_id, { ...r, created_at: new Date(r.created_at) }]),
  );
  const mapaUltimaDoLead = new Map(
    ultimasDoLead.rows.map((r) => [r.lead_id, { ...r, created_at: new Date(r.created_at) }]),
  );

  return todosLeads
    .map((lead) => {
      const ultima = mapaUltimaGeral.get(lead.id);
      const ultimaDoLead = mapaUltimaDoLead.get(lead.id);
      return {
        resumo: {
          leadId: lead.id,
          nome: lead.nome,
          telefone: lead.telefone,
          status: (lead.agentePausado ? "pausado" : "ativo") as "ativo" | "pausado",
          ultimaMensagem: ultima
            ? { conteudo: ultima.conteudo, enviadaEm: ultima.created_at.toISOString() }
            : null,
          janela24hExpiraEm: ultimaDoLead
            ? new Date(ultimaDoLead.created_at.getTime() + JANELA_24H_MS).toISOString()
            : null,
        },
        ordenacao: ultima ? ultima.created_at.getTime() : 0,
      };
    })
    .sort((a, b) => b.ordenacao - a.ordenacao)
    .map((item) => item.resumo);
}

conversasRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const resumos = await withClinicaContext(req.clinicaId, (tx) => listarResumos(tx, req.clinicaId!));
    res.json(resumos);
  } catch (err) {
    next(err);
  }
});

interface MensagemResposta {
  id: string;
  origem: "lead" | "agente" | "clinica";
  conteudo: string;
  enviadaEm: string;
}

async function buscarLead(
  tx: Tx,
  clinicaId: string,
  leadId: string,
): Promise<{ id: string; nome: string | null; telefone: string; agentePausado: boolean } | null> {
  const [linha] = await tx
    .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone, agentePausado: leads.agentePausado })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
  return linha ?? null;
}

async function buscarJanela24h(tx: Tx, clinicaId: string, leadId: string): Promise<string | null> {
  const [linha] = await tx
    .select({ createdAt: conversas.createdAt })
    .from(conversas)
    .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId), eq(conversas.papel, "user")))
    .orderBy(desc(conversas.createdAt))
    .limit(1);
  return linha ? new Date(linha.createdAt.getTime() + JANELA_24H_MS).toISOString() : null;
}

async function buscarMensagens(tx: Tx, clinicaId: string, leadId: string): Promise<MensagemResposta[]> {
  const linhas = await tx
    .select({
      id: conversas.id,
      papel: conversas.papel,
      conteudo: conversas.conteudo,
      enviadoPorHumano: conversas.enviadoPorHumano,
      createdAt: conversas.createdAt,
    })
    .from(conversas)
    .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId)))
    .orderBy(asc(conversas.createdAt));

  return linhas.map((l) => ({
    id: l.id,
    origem: l.papel === "user" ? "lead" : l.enviadoPorHumano ? "clinica" : "agente",
    conteudo: l.conteudo,
    enviadaEm: l.createdAt.toISOString(),
  }));
}

conversasRouter.get("/:leadId", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;
    const { leadId } = req.params;

    const resultado = await withClinicaContext(clinicaId, async (tx) => {
      const lead = await buscarLead(tx, clinicaId, leadId);
      if (!lead) return null;
      const [janela24hExpiraEm, mensagens] = await Promise.all([
        buscarJanela24h(tx, clinicaId, leadId),
        buscarMensagens(tx, clinicaId, leadId),
      ]);
      return {
        lead: {
          id: lead.id,
          nome: lead.nome,
          telefone: lead.telefone,
          status: (lead.agentePausado ? "pausado" : "ativo") as "ativo" | "pausado",
          janela24hExpiraEm,
        },
        mensagens,
      };
    });

    if (!resultado) {
      res.status(404).json({ error: "Lead não encontrado" });
      return;
    }

    res.json(resultado);
  } catch (err) {
    next(err);
  }
});

async function definirPausa(
  clinicaId: string,
  leadId: string,
  agentePausado: boolean,
): Promise<string | null> {
  const [atualizado] = await withClinicaContext(clinicaId, (tx) =>
    tx
      .update(leads)
      .set({ agentePausado })
      .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)))
      .returning({ id: leads.id }),
  );
  return atualizado?.id ?? null;
}

conversasRouter.post("/:leadId/pausar", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const id = await definirPausa(req.clinicaId, req.params.leadId, true);
    if (!id) {
      res.status(404).json({ error: "Lead não encontrado" });
      return;
    }
    res.json({ id });
  } catch (err) {
    next(err);
  }
});

conversasRouter.post("/:leadId/retomar", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const id = await definirPausa(req.clinicaId, req.params.leadId, false);
    if (!id) {
      res.status(404).json({ error: "Lead não encontrado" });
      return;
    }
    res.json({ id });
  } catch (err) {
    next(err);
  }
});

conversasRouter.post("/:leadId/mensagens", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;
    const { leadId } = req.params;
    const { texto } = req.body ?? {};

    if (typeof texto !== "string" || !texto.trim()) {
      res.status(400).json({ error: "Campo 'texto' é obrigatório" });
      return;
    }

    type Validacao =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "ok"; telefone: string };

    const validacao = await withClinicaContext(clinicaId, async (tx): Promise<Validacao> => {
      const lead = await buscarLead(tx, clinicaId, leadId);
      if (!lead) return { tipo: "erro", status: 404, corpo: { error: "Lead não encontrado" } };

      if (!lead.agentePausado) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "O agente precisa estar pausado para enviar uma mensagem manual" },
        };
      }

      const janela24hExpiraEm = await buscarJanela24h(tx, clinicaId, leadId);
      if (!janela24hExpiraEm || new Date(janela24hExpiraEm).getTime() <= Date.now()) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "A janela de 24 horas para responder esse paciente expirou" },
        };
      }

      return { tipo: "ok", telefone: lead.telefone };
    });

    if (validacao.tipo === "erro") {
      res.status(validacao.status).json(validacao.corpo);
      return;
    }

    try {
      await enviarMensagemWhatsapp(clinicaId, validacao.telefone, texto.trim(), true);
    } catch (erroEnvio) {
      if (erroEnvio instanceof WhatsappEnvioError) {
        res.status(502).json({ error: erroEnvio.message });
        return;
      }
      throw erroEnvio;
    }

    const [ultima] = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({ id: conversas.id })
        .from(conversas)
        .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId)))
        .orderBy(desc(conversas.createdAt))
        .limit(1),
    );

    res.status(201).json({ id: ultima.id });
  } catch (err) {
    next(err);
  }
});
