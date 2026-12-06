import { eq, like } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { asClient } from "@/db/client";
import { db, endPools } from "@/db/owner";
import {
  auditLogs,
  patients,
  rateLimits,
  userPhotos,
  users,
} from "@/db/schema";
import { registerClientPatient } from "@/modules/clients/context";
import {
  getClientPhoto,
  getOwnPhoto,
  getProfile,
  removeUserPhoto,
  renameClient,
  saveUserPhoto,
} from "@/modules/clients/profile";
import {
  anonymizePatient,
  getPatient,
  searchPatients,
} from "@/modules/patients/patients";

import { CLINIC, otherClinic } from "../helpers/clinic";

// Fictitious people only.
const DOMAIN = "@perfil-cliente.example.test";
let clinicB: string;
let png: Buffer;
let ana: { clinicId: string; patientId: string; userId: string };
let bia: typeof ana;

async function createClient(local: string, phone: string) {
  const [user] = await db
    .insert(users)
    .values({
      name: `Perfil ${local}`,
      email: `${local}${DOMAIN}`,
      role: "client",
    })
    .returning({ id: users.id });
  const patientId = await registerClientPatient({
    clinicId: CLINIC,
    userId: user!.id,
    name: `Perfil Cliente ${local}`,
    phone,
    email: null,
  });
  return { clinicId: CLINIC, patientId, userId: user!.id };
}

async function cleanup() {
  await db.delete(patients).where(like(patients.name, "Perfil Cliente %"));
  const created = await db
    .select({ id: users.id })
    .from(users)
    .where(like(users.email, `%${DOMAIN}`));
  for (const { id } of created) {
    await db.delete(auditLogs).where(eq(auditLogs.actorUserId, id));
    await db.delete(users).where(eq(users.id, id));
  }
  await db.delete(rateLimits).where(like(rateLimits.key, "profile-photo:%"));
}

const upload = (ctx: typeof ana, bytes = png) =>
  saveUserPhoto(ctx, { bytes, mimeType: "image/png" });

async function photoOf(ctx: typeof ana) {
  const result = await upload(ctx);
  if (!result.ok) throw new Error(result.formError);
  return result.photoId;
}

beforeAll(async () => {
  clinicB = await otherClinic("clinica-perfil-teste");
  png = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: "#2A0081" },
  })
    .png()
    .toBuffer();
});

beforeEach(async () => {
  await cleanup();
  ana = await createClient("ana", "+5511900004801");
  bia = await createClient("bia", "+5511900004802");
});

afterAll(async () => {
  await cleanup();
  await endPools();
});

describe("client profile", () => {
  it("stores a small WebP and replaces it on the next upload", async () => {
    const first = await photoOf(ana);
    const second = await photoOf(ana);
    expect(second).not.toBe(first);
    const rows = await db
      .select()
      .from(userPhotos)
      .where(eq(userPhotos.userId, ana.userId));
    expect(rows).toHaveLength(1);
    const meta = await sharp(rows[0]!.data).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 256, 192]);
    expect(await getProfile(ana)).toEqual({
      phone: "+5511900004801",
      photoId: second,
    });
  });

  it("keeps the old photo when the new file is not an image", async () => {
    const id = await photoOf(ana);
    expect((await upload(ana, Buffer.from("texto"))).ok).toBe(false);
    expect((await getProfile(ana)).photoId).toBe(id);
  });

  it("limits uploads to 10 in 10 minutes", async () => {
    for (let i = 0; i < 10; i++) expect((await upload(ana)).ok).toBe(true);
    expect((await upload(ana)).ok).toBe(false);
  });

  it("a client neither reads nor changes another's photo", async () => {
    const id = await photoOf(ana);
    expect(await getOwnPhoto(bia, id)).toBeNull();
    await asClient(bia, (tx) =>
      tx.delete(userPhotos).where(eq(userPhotos.userId, ana.userId)),
    );
    expect(await getOwnPhoto(ana, id)).not.toBeNull();
    await expect(
      asClient(bia, (tx) =>
        tx
          .insert(userPhotos)
          .values({ userId: ana.userId, data: png, byteSize: 1 })
          .onConflictDoUpdate({
            target: userPhotos.userId,
            set: { byteSize: 1 },
          }),
      ),
    ).rejects.toThrow();
  });

  it("only her clinic sees it, in the record and in the list", async () => {
    const id = await photoOf(ana);
    expect(await getClientPhoto(CLINIC, id)).not.toBeNull();
    expect(await getClientPhoto(clinicB, id)).toBeNull();
    expect((await getPatient(CLINIC, ana.patientId))?.photoId).toBe(id);
    const { items } = await searchPatients(CLINIC, { term: "Perfil Cliente" });
    expect(items.map((item) => item.photoId)).toEqual([id, null]);
  });

  it("hidden while the link is pending and after anonymizing", async () => {
    const id = await photoOf(ana);
    await db
      .update(patients)
      .set({ pendingLinkPatientId: bia.patientId })
      .where(eq(patients.id, ana.patientId));
    expect(await getClientPhoto(CLINIC, id)).toBeNull();
    await db
      .update(patients)
      .set({ pendingLinkPatientId: null })
      .where(eq(patients.id, ana.patientId));
    expect(await getClientPhoto(CLINIC, id)).not.toBeNull();
    const [admin] = await db
      .insert(users)
      .values({
        name: "Dona",
        email: `dona${DOMAIN}`,
        role: "admin",
        clinicId: CLINIC,
      })
      .returning({ id: users.id });
    const result = await anonymizePatient(CLINIC, ana.patientId, admin!.id);
    expect(result.ok).toBe(true);
    expect(await getClientPhoto(CLINIC, id)).toBeNull();
    await db.delete(patients).where(eq(patients.id, ana.patientId));
  });

  it("removing it, or deleting the account, deletes the image", async () => {
    await photoOf(ana);
    await removeUserPhoto(ana);
    expect((await getProfile(ana)).photoId).toBeNull();
    await photoOf(bia);
    await db.delete(auditLogs).where(eq(auditLogs.actorUserId, bia.userId));
    await db.delete(users).where(eq(users.id, bia.userId));
    expect(
      await db
        .select({ id: userPhotos.id })
        .from(userPhotos)
        .where(eq(userPhotos.userId, bia.userId)),
    ).toEqual([]);
  });

  it("renames the account, never the clinic record", async () => {
    await renameClient(ana.userId, "Nome Novo");
    const [user] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, ana.userId));
    expect(user?.name).toBe("Nome Novo");
    expect((await getPatient(CLINIC, ana.patientId))?.name).toBe(
      "Perfil Cliente ana",
    );
  });
});
