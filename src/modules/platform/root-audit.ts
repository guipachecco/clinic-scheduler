import "server-only";

import { desc, eq } from "drizzle-orm";

import { platformDb } from "@/db/client";
import { auditLogs, clinics, users } from "@/db/schema";
import { logger } from "@/lib/logger";

// Root's own actions (audit_logs rows whose actor is a root account), for "Registro": who
// changed a password, turned a clinic off or moved money, and when.

// No clinic_id on purpose: platform_clinic_usage reads a clinic's last
// activity from audit_logs, and root's visits must not count as hers. Name
// the clinic in `changes` instead.
export async function logRootAction(input: {
  userId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  changes?: Record<string, unknown>;
}): Promise<void> {
  // Never fails the action it records: the change already happened.
  try {
    await platformDb.insert(auditLogs).values({
      actorType: "root",
      actorUserId: input.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      changes: input.changes,
    });
  } catch (error) {
    logger.error("root audit insert failed", { error });
  }
}

export async function listRootActions(limit = 200) {
  return (
    platformDb
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        changes: auditLogs.changes,
        createdAt: auditLogs.createdAt,
        actorName: users.name,
        clinicName: clinics.name,
      })
      .from(auditLogs)
      .innerJoin(users, eq(users.id, auditLogs.actorUserId))
      .leftJoin(clinics, eq(clinics.id, auditLogs.clinicId))
      // Everything a root account did, also what older code logged as "admin".
      .where(eq(users.role, "root"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
  );
}
