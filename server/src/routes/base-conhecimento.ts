import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { baseConhecimento } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const baseConhecimentoRouter = Router();

function normalizarTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
    .map((tag) => tag.trim());
}

baseConhecimentoRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const linhas = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({
          id: baseConhecimento.id,
          titulo: baseConhecimento.titulo,
          conteudo: baseConhecimento.conteudo,
          tags: baseConhecimento.tags,
        })
        .from(baseConhecimento)
        .where(eq(baseConhecimento.clinicaId, clinicaId))
        .orderBy(asc(baseConhecimento.titulo)),
    );

    res.json(linhas.map((linha) => ({ ...linha, tags: linha.tags ?? [] })));
  } catch (err) {
    next(err);
  }
});

baseConhecimentoRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { titulo, conteudo, tags } = req.body ?? {};

    if (typeof titulo !== "string" || !titulo.trim()) {
      res.status(400).json({ error: "Campo 'titulo' é obrigatório" });
      return;
    }

    if (typeof conteudo !== "string" || !conteudo.trim()) {
      res.status(400).json({ error: "Campo 'conteudo' é obrigatório" });
      return;
    }

    const tagsNormalizadas = normalizarTags(tags);

    const itemCriado = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .insert(baseConhecimento)
        .values({
          clinicaId,
          titulo: titulo.trim(),
          conteudo: conteudo.trim(),
          tags: tagsNormalizadas,
        })
        .returning({ id: baseConhecimento.id });

      return linha;
    });

    res.status(201).json({ id: itemCriado.id });
  } catch (err) {
    next(err);
  }
});

baseConhecimentoRouter.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;
    const { titulo, conteudo, tags } = req.body ?? {};

    const atualizacoes: Partial<{ titulo: string; conteudo: string; tags: string[] }> = {};

    if (titulo !== undefined) {
      if (typeof titulo !== "string" || !titulo.trim()) {
        res.status(400).json({ error: "Campo 'titulo' inválido" });
        return;
      }
      atualizacoes.titulo = titulo.trim();
    }

    if (conteudo !== undefined) {
      if (typeof conteudo !== "string" || !conteudo.trim()) {
        res.status(400).json({ error: "Campo 'conteudo' inválido" });
        return;
      }
      atualizacoes.conteudo = conteudo.trim();
    }

    if (tags !== undefined) {
      atualizacoes.tags = normalizarTags(tags);
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const itemAtualizado = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .update(baseConhecimento)
        .set(atualizacoes)
        .where(and(eq(baseConhecimento.id, id), eq(baseConhecimento.clinicaId, clinicaId)))
        .returning({ id: baseConhecimento.id });

      return linha ?? null;
    });

    if (!itemAtualizado) {
      res.status(404).json({ error: "Item não encontrado" });
      return;
    }

    res.json({ id: itemAtualizado.id });
  } catch (err) {
    next(err);
  }
});

baseConhecimentoRouter.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;

    const itemExcluido = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .delete(baseConhecimento)
        .where(and(eq(baseConhecimento.id, id), eq(baseConhecimento.clinicaId, clinicaId)))
        .returning({ id: baseConhecimento.id });

      return linha ?? null;
    });

    if (!itemExcluido) {
      res.status(404).json({ error: "Item não encontrado" });
      return;
    }

    res.json({ id: itemExcluido.id });
  } catch (err) {
    next(err);
  }
});
