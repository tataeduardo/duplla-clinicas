import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import { leads } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const leadsRouter = Router();

leadsRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const linhas = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone })
        .from(leads)
        .where(eq(leads.clinicaId, clinicaId))
        .orderBy(asc(leads.nome)),
    );

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});
