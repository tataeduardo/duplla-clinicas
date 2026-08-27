import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";

declare global {
  namespace Express {
    interface Request {
      clinicaId?: string;
      rawBody?: Buffer;
    }
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveTenant(req: Request, res: Response, next: NextFunction) {
  const clinicaId = req.header("x-clinica-id");

  if (!clinicaId) {
    res.status(400).json({ error: "Header x-clinica-id é obrigatório" });
    return;
  }

  if (!UUID_REGEX.test(clinicaId)) {
    res.status(400).json({ error: "Header x-clinica-id inválido (esperado UUID)" });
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
