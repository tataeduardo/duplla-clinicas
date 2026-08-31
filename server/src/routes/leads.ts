import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { leads } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";

export const leadsRouter = Router();

leadsRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const linhas = await db
      .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone })
      .from(leads)
      .where(eq(leads.clinicaId, req.clinicaId))
      .orderBy(asc(leads.nome));

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});
