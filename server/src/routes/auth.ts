import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";
import { SESSION_COOKIE_NAME, getJwtSecret } from "../lib/session.js";

export const authRouter = Router();

const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

authRouter.post("/login", async (req, res, next) => {
  try {
    const { email, senha } = req.body as { email?: string; senha?: string };

    if (!email || !senha) {
      res.status(400).json({ error: "E-mail e senha são obrigatórios" });
      return;
    }

    const emailNormalizado = email.trim().toLowerCase();

    const [clinica] = await db
      .select({ id: clinicas.id, passwordHash: clinicas.passwordHash })
      .from(clinicas)
      .where(eq(clinicas.email, emailNormalizado));

    if (!clinica || !clinica.passwordHash) {
      res.status(401).json({ error: "E-mail ou senha inválidos" });
      return;
    }

    const senhaValida = await bcrypt.compare(senha, clinica.passwordHash);
    if (!senhaValida) {
      res.status(401).json({ error: "E-mail ou senha inválidos" });
      return;
    }

    const token = jwt.sign({ clinicaId: clinica.id }, getJwtSecret(), { expiresIn: "7d" });

    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: COOKIE_MAX_AGE_MS,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  res.json({ ok: true });
});
