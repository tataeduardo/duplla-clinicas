import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

if (!process.env.APP_DATABASE_URL) {
  throw new Error("APP_DATABASE_URL não configurada");
}

export const pool = new Pool({ connectionString: process.env.APP_DATABASE_URL });
export const db = drizzle(pool, { schema });
