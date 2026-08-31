import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, pool } from "./client.js";
import { clinicas } from "./schema.js";

const EMAIL_DEV = "dona@clinicasorriso.com.br";
const SENHA_DEV = "duplla123";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("O script de seed não deve rodar em produção.");
  }

  const passwordHash = await bcrypt.hash(SENHA_DEV, 10);

  const [existente] = await db
    .select({ id: clinicas.id })
    .from(clinicas)
    .where(eq(clinicas.email, EMAIL_DEV));

  if (existente) {
    await db.update(clinicas).set({ passwordHash }).where(eq(clinicas.id, existente.id));
    console.log(`clínica de desenvolvimento atualizada: ${EMAIL_DEV}`);
  } else {
    await db.insert(clinicas).values({
      nome: "Clínica Sorriso",
      tipo: "odontologica",
      email: EMAIL_DEV,
      passwordHash,
    });
    console.log(`clínica de desenvolvimento criada: ${EMAIL_DEV} / senha: ${SENHA_DEV}`);
  }

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
