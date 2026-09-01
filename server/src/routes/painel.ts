import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";
import { getDashboardData } from "../services/dashboard.js";

export const painelRouter = Router();

painelRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const [clinica] = await db
      .select({ id: clinicas.id, nome: clinicas.nome, email: clinicas.email })
      .from(clinicas)
      .where(eq(clinicas.id, req.clinicaId));

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    res.json(clinica);
  } catch (err) {
    next(err);
  }
});

painelRouter.get("/dashboard", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const dados = await withClinicaContext(clinicaId, (tx) => getDashboardData(tx, clinicaId));
    res.json(dados);
  } catch (err) {
    next(err);
  }
});
