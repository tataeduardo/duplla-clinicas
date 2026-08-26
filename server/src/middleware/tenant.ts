import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";

declare global {
  namespace Express {
    interface Request {
      clinicaId?: string;
    }
  }
}

export async function resolveTenant(req: Request, res: Response, next: NextFunction) {
  const clinicaId = req.header("x-clinica-id");

  if (!clinicaId) {
    res.status(400).json({ error: "Header x-clinica-id é obrigatório" });
    return;
  }

  try {
    const [clinica] = await db
      .select({ id: clinicas.id })
      .from(clinicas)
      .where(eq(clinicas.id, clinicaId));

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    req.clinicaId = clinica.id;
    next();
  } catch (err) {
    next(err);
  }
}
