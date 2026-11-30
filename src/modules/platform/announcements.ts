import "server-only";

import { desc, eq, gte, isNull, or } from "drizzle-orm";

import { panelDb, platformDb } from "@/db/client";
import { announcements } from "@/db/schema";

// Notices root writes for every clinic's panel ("Avisos").

export type AnnouncementTone = "info" | "warning";

export async function listAnnouncements() {
  return platformDb
    .select()
    .from(announcements)
    .orderBy(desc(announcements.createdAt));
}

// The ones still showing on `today` ("YYYY-MM-DD", Brasília), for the panel.
export async function listActiveAnnouncements(today: string) {
  return panelDb
    .select({
      id: announcements.id,
      title: announcements.title,
      body: announcements.body,
      tone: announcements.tone,
    })
    .from(announcements)
    .where(or(isNull(announcements.endsOn), gte(announcements.endsOn, today)))
    .orderBy(desc(announcements.createdAt))
    .limit(3);
}

export async function addAnnouncement(input: {
  title: string;
  body: string;
  tone: AnnouncementTone;
  endsOn: string | null;
}) {
  const [row] = await platformDb
    .insert(announcements)
    .values(input)
    .returning({ id: announcements.id });
  return row!.id;
}

export async function deleteAnnouncement(id: string) {
  await platformDb.delete(announcements).where(eq(announcements.id, id));
}
