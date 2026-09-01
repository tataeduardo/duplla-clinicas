import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { db } from "./client.js";
import type * as schema from "./schema.js";

export type Tx = NodePgDatabase<typeof schema>;

export async function withClinicaContext<T>(
  clinicaId: string,
  callback: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.clinica_id', ${clinicaId}, true)`);
    return callback(tx);
  });
}
