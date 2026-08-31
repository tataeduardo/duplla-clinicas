import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { SESSION_COOKIE_NAME, getJwtSecret } from "../lib/session.js";

declare global {
  namespace Express {
    interface Request {
      clinicaId?: string;
      rawBody?: Buffer;
    }
  }
}

interface SessionPayload {
  clinicaId: string;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (!token) {
    res.status(401).json({ error: "Não autenticado" });
    return;
  }

  let secret: string;
  try {
    secret = getJwtSecret();
  } catch (err) {
    next(err);
    return;
  }

  try {
    const payload = jwt.verify(token, secret) as SessionPayload;
    req.clinicaId = payload.clinicaId;
    next();
  } catch {
    res.status(401).json({ error: "Sessão inválida ou expirada" });
  }
}
