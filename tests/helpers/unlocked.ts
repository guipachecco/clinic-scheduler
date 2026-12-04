import { sql } from "drizzle-orm";

import { db } from "@/db/owner";

type OwnerTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Cleans up what the lock of a completed clinical anamnesis protects: the
// tests' database user is a superuser, so it may skip the triggers.
export function unlocked<T>(fn: (tx: OwnerTx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    return fn(tx);
  });
}
