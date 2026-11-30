import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { inClinic } from "@/db/client";
import { db, endPools } from "@/db/owner";
import { supportTickets, users } from "@/db/schema";
import {
  addAnnouncement,
  listActiveAnnouncements,
} from "@/modules/platform/announcements";
import { listRootActions, logRootAction } from "@/modules/platform/root-audit";
import {
  answerTicket,
  countUnresolvedTickets,
  createTicket,
  listAllTickets,
  listClinicTickets,
} from "@/modules/support/tickets";

import { CLINIC, otherClinic } from "../helpers/clinic";

// Migration 0045: tickets stay inside their clinic for app_panel, root
// (app_platform) reads all and answers; notices reach every panel; root's
// own actions are logged and readable. Every record here is fictitious.

let clinicB: string;
let adminA: string;
let rootId: string;

const ticket = {
  kind: "bug" as const,
  title: "Horário some da agenda",
  description: "Marquei às 14h e não aparece.",
  place: "Agenda",
};

beforeEach(async () => {
  await db.execute(
    sql`truncate table support_tickets, announcements, audit_logs, users cascade`,
  );
  clinicB = await otherClinic();
  const [a] = await db
    .insert(users)
    .values({
      name: "Dona A",
      email: "dona-a@example.com",
      role: "admin",
      clinicId: CLINIC,
    })
    .returning({ id: users.id });
  const [r] = await db
    .insert(users)
    .values({ name: "Root", email: "root@example.com", role: "root" })
    .returning({ id: users.id });
  adminA = a!.id;
  rootId = r!.id;
});

afterAll(async () => {
  await endPools();
});

describe("support tickets", () => {
  it("a clinic sees only its own tickets", async () => {
    await createTicket(CLINIC, { userId: adminA, name: "Dona A" }, ticket);
    expect(await listClinicTickets(CLINIC)).toHaveLength(1);
    expect(await listClinicTickets(clinicB)).toHaveLength(0);
  });

  it("app_panel cannot open a ticket for another clinic", async () => {
    await expect(
      inClinic(CLINIC, (tx) =>
        tx.insert(supportTickets).values({
          clinicId: clinicB,
          authorName: "Intrusa",
          ...ticket,
        }),
      ),
    ).rejects.toThrow();
  });

  it("app_panel cannot change the status or the answer", async () => {
    const id = await createTicket(
      CLINIC,
      { userId: adminA, name: "Dona A" },
      ticket,
    );
    await expect(
      inClinic(CLINIC, (tx) =>
        tx
          .update(supportTickets)
          .set({ status: "done" })
          .where(eq(supportTickets.id, id)),
      ),
    ).rejects.toThrow();
  });

  it("root sees every clinic's tickets and answers them", async () => {
    const id = await createTicket(
      CLINIC,
      { userId: adminA, name: "Dona A" },
      ticket,
    );
    expect(await countUnresolvedTickets()).toBe(1);
    const all = await listAllTickets();
    expect(all.map((r) => r.ticket.id)).toEqual([id]);

    expect(
      await answerTicket(id, { status: "done", reply: "Corrigido." }),
    ).toBe(CLINIC);
    const [mine] = await listClinicTickets(CLINIC);
    expect(mine).toMatchObject({ status: "done", reply: "Corrigido." });
    expect(mine!.repliedAt).toBeInstanceOf(Date);
    expect(await countUnresolvedTickets()).toBe(0);
  });
});

describe("announcements", () => {
  it("the panel sees the ones still on, not the expired", async () => {
    await addAnnouncement({
      title: "No ar",
      body: "Sem data.",
      tone: "info",
      endsOn: null,
    });
    await addAnnouncement({
      title: "Até hoje",
      body: "Acaba hoje.",
      tone: "warning",
      endsOn: "2026-11-29",
    });
    await addAnnouncement({
      title: "Velho",
      body: "Já saiu.",
      tone: "info",
      endsOn: "2026-11-28",
    });
    const titles = (await listActiveAnnouncements("2026-11-29")).map(
      (a) => a.title,
    );
    expect(titles.sort()).toEqual(["Até hoje", "No ar"]);
  });
});

describe("root log", () => {
  it("lists what root accounts did, not what clinic admins did", async () => {
    await logRootAction({
      userId: rootId,
      action: "ledger.deleted",
      entityType: "zemana_ledger",
    });
    await db.execute(
      sql`insert into audit_logs (clinic_id, actor_type, actor_user_id, action, entity_type)
          values (${CLINIC}, 'admin', ${adminA}, 'patient.created', 'patient')`,
    );
    const rows = await listRootActions();
    expect(rows.map((r) => [r.action, r.actorName])).toEqual([
      ["ledger.deleted", "Root"],
    ]);
  });
});
