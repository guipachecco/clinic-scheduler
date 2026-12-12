import "server-only";

import { asc, eq } from "drizzle-orm";

import { inClinic, platformDb, type Tx } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import {
  auditLogs,
  clinics,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
  expenseCategories,
  FLEXIBLE_SERVICE_SLUG,
  OTHER_CATEGORY_SLUG,
  paymentMethods,
  PRODUCT_OTHER_CATEGORY_NAME,
  productCategories,
  serviceCategories,
  services,
  zemanaSubscriptions,
} from "@/db/schema";

import type { BusinessType } from "@/modules/business-type/vocabulary";
import { CLINIC_BRANDING, resolvePalette } from "@/modules/branding/palettes";

import {
  RESERVED_SLUG_ERROR,
  RESERVED_SLUGS,
  type ClinicEditValues,
  type ClinicFormInput,
} from "./fields";
import {
  DEFAULT_CLINIC_MODULES,
  modulesSchema,
  type ClinicModule,
} from "./modules";

// Data functions for the clinics themselves. Only root creates or changes
// clinics (as app_platform); every other module receives a clinicId and stays
// inside it (as app_panel, through inClinic).

export type ClinicSummary = {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  anamnesisTemplate: string | null;
  businessType: BusinessType;
  modules: ClinicModule[];
  whatsappRemindersEnabled: boolean;
};

export type ClinicResult =
  | { ok: true; id: string }
  | {
      ok: false;
      fieldErrors: Partial<
        Record<keyof ClinicFormInput | keyof ClinicEditValues, string>
      >;
    };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SLUG_TAKEN = "Já existe uma clínica com este endereço.";

const summaryColumns = {
  id: clinics.id,
  slug: clinics.slug,
  name: clinics.name,
  isActive: clinics.isActive,
  anamnesisTemplate: clinics.anamnesisTemplate,
  businessType: clinics.businessType,
  modules: clinics.modules,
  whatsappRemindersEnabled: clinics.whatsappRemindersEnabled,
};

export async function getClinic(id: string): Promise<ClinicSummary | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const [row] = await inClinic(id, (tx) =>
    tx.select(summaryColumns).from(clinics).where(eq(clinics.id, id)).limit(1),
  );
  return row ?? null;
}

// What the anamnesis PDF prints at the top of the page. Read on its own so the
// session type (ClinicSummary) stays small.
export type ClinicLetterhead = {
  name: string;
  professionalName: string | null;
  professionalRegistration: string | null;
  address: string | null;
  whatsappPhone: string | null;
  contactEmail: string | null;
  logoMediaId: string | null;
};

export async function getClinicLetterhead(
  clinicId: string,
): Promise<ClinicLetterhead | null> {
  if (!UUID_PATTERN.test(clinicId)) return null;
  const [row] = await inClinic(clinicId, (tx) =>
    tx
      .select({
        name: clinics.name,
        professionalName: clinics.professionalName,
        professionalRegistration: clinics.professionalRegistration,
        address: clinics.address,
        whatsappPhone: clinics.whatsappPhone,
        contactEmail: clinics.contactEmail,
        logoMediaId: clinics.logoMediaId,
      })
      .from(clinics)
      .where(eq(clinics.id, clinicId))
      .limit(1),
  );
  return row ?? null;
}

export async function getClinicBySlug(
  slug: string,
): Promise<ClinicSummary | null> {
  // The slug is all there is before the clinic is known: app_platform.
  const [row] = await platformDb
    .select(summaryColumns)
    .from(clinics)
    .where(eq(clinics.slug, slug))
    .limit(1);
  return row ?? null;
}

// The addresses of the clinics whose page is public, for the sitemap.
export async function listActiveClinicSlugs(): Promise<string[]> {
  const rows = await platformDb
    .select({ slug: clinics.slug })
    .from(clinics)
    .where(eq(clinics.isActive, true))
    .orderBy(asc(clinics.slug));
  return rows.map((row) => row.slug);
}

export async function listClinics(): Promise<
  (ClinicSummary & {
    inBenchmarks: boolean;
    // Zemana plan and billing situation; null when the clinic has no subscription.
    plan: string | null;
    subscriptionStatus: "active" | "overdue" | "cancelled" | null;
  })[]
> {
  return platformDb
    .select({
      ...summaryColumns,
      inBenchmarks: clinics.inBenchmarks,
      plan: zemanaSubscriptions.plan,
      subscriptionStatus: zemanaSubscriptions.status,
    })
    .from(clinics)
    .leftJoin(zemanaSubscriptions, eq(zemanaSubscriptions.clinicId, clinics.id))
    .orderBy(asc(clinics.name));
}

// What root's "Desempenho" needs to tell how far each clinic set itself up.
export async function listClinicSetup() {
  return platformDb
    .select({
      id: clinics.id,
      slug: clinics.slug,
      name: clinics.name,
      isActive: clinics.isActive,
      createdAt: clinics.createdAt,
      whatsappPhone: clinics.whatsappPhone,
      contactEmail: clinics.contactEmail,
      logoMediaId: clinics.logoMediaId,
      coverMediaId: clinics.coverMediaId,
      headline: clinics.headline,
      about: clinics.about,
      onlineBookingEnabled: clinics.onlineBookingEnabled,
    })
    .from(clinics)
    .orderBy(asc(clinics.name));
}

export type ClinicSetup = Awaited<ReturnType<typeof listClinicSetup>>[number];

// Creates the clinic with what every clinic needs to start: the "Outros"
// category and the flexible "Avaliação / encaixe" service (as migration 0005
// did for the first clinic), the "Outros" product category (as migration
// 0028 did), plus the default payment methods and expense
// categories (as migration 0009 did).
// Runs inside the caller's transaction, so a signup can create the clinic and
// its owner together or not at all. A unique violation on the slug is left to
// the caller (createClinic turns it into a field error).
export async function insertClinicTx(
  tx: Tx,
  values: ClinicFormInput,
  actor: { type: "admin"; userId: string } | { type: "system" },
): Promise<ClinicResult> {
  // Also checked by the form schema; repeated here for every other caller.
  if (RESERVED_SLUGS.has(values.slug)) {
    return { ok: false, fieldErrors: { slug: RESERVED_SLUG_ERROR } };
  }
  const [taken] = await tx
    .select({ id: clinics.id })
    .from(clinics)
    .where(eq(clinics.slug, values.slug))
    .limit(1);
  if (taken) return { ok: false, fieldErrors: { slug: SLUG_TAKEN } };

  const [clinic] = await tx
    .insert(clinics)
    .values({
      name: values.name,
      slug: values.slug,
      businessType: values.businessType ?? "clinic",
      modules: modulesSchema.parse(values.modules ?? DEFAULT_CLINIC_MODULES),
      theme: { paletteId: resolvePalette(values.slug, undefined).id },
      displayName: CLINIC_BRANDING[values.slug]?.displayName ?? null,
      areaLabel: CLINIC_BRANDING[values.slug]?.areaLabel ?? null,
    })
    .returning({ id: clinics.id });
  const clinicId = clinic!.id;

  const [category] = await tx
    .insert(serviceCategories)
    .values({
      clinicId,
      name: "Outros",
      slug: OTHER_CATEGORY_SLUG,
      sortOrder: 999,
      isActive: true,
    })
    .returning({ id: serviceCategories.id });
  await tx.insert(services).values({
    clinicId,
    categoryId: category!.id,
    name: "Avaliação / encaixe",
    slug: FLEXIBLE_SERVICE_SLUG,
    durationMinutes: 30,
    priceCents: null,
    priceDisplay: "hidden",
    requiresApproval: false,
    onlineBookingEnabled: false,
    isActive: true,
    isFlexible: true,
    sortOrder: 0,
  });
  await tx.insert(productCategories).values({
    clinicId,
    name: PRODUCT_OTHER_CATEGORY_NAME,
    sortOrder: 999,
  });
  await tx.insert(paymentMethods).values(
    DEFAULT_PAYMENT_METHODS.map((name, sortOrder) => ({
      clinicId,
      name,
      sortOrder,
    })),
  );
  await tx.insert(expenseCategories).values(
    DEFAULT_EXPENSE_CATEGORIES.map((name, sortOrder) => ({
      clinicId,
      name,
      sortOrder,
    })),
  );

  await tx.insert(auditLogs).values({
    clinicId,
    actorType: actor.type,
    actorUserId: actor.type === "admin" ? actor.userId : null,
    action: "clinic.created",
    entityType: "clinic",
    entityId: clinicId,
  });
  return { ok: true, id: clinicId };
}

export async function createClinic(
  values: ClinicFormInput,
  actorUserId: string,
): Promise<ClinicResult> {
  try {
    return await platformDb.transaction((tx) =>
      insertClinicTx(tx, values, { type: "admin", userId: actorUserId }),
    );
  } catch (error) {
    if (isUniqueViolation(error, "clinics_slug_unique")) {
      return { ok: false, fieldErrors: { slug: SLUG_TAKEN } };
    }
    throw new Error("Não foi possível criar a clínica.", { cause: error });
  }
}

export async function getClinicForEdit(id: string): Promise<{
  id: string;
  slug: string;
  name: string;
  businessType: BusinessType;
  modules: ClinicModule[];
} | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const [row] = await platformDb
    .select({
      id: clinics.id,
      slug: clinics.slug,
      name: clinics.name,
      businessType: clinics.businessType,
      modules: clinics.modules,
    })
    .from(clinics)
    .where(eq(clinics.id, id))
    .limit(1);
  return row ?? null;
}

// Root changes the name, the type and the modules of a clinic (never the
// slug). Turning a module off keeps its data; only the switches change.
export async function updateClinic(
  id: string,
  values: ClinicEditValues,
  actorUserId: string,
): Promise<ClinicResult> {
  const notFound: ClinicResult = {
    ok: false,
    fieldErrors: { name: "Clínica não encontrada." },
  };
  if (!UUID_PATTERN.test(id)) return notFound;
  return platformDb.transaction(async (tx): Promise<ClinicResult> => {
    const [current] = await tx
      .select({
        name: clinics.name,
        businessType: clinics.businessType,
        modules: clinics.modules,
      })
      .from(clinics)
      .where(eq(clinics.id, id))
      .limit(1);
    if (!current) return notFound;
    await tx
      .update(clinics)
      .set({
        name: values.name,
        businessType: values.businessType,
        modules: values.modules,
        updatedAt: new Date(),
      })
      .where(eq(clinics.id, id));
    await tx.insert(auditLogs).values({
      clinicId: id,
      actorType: "admin",
      actorUserId,
      action: "clinic.updated",
      entityType: "clinic",
      entityId: id,
      changes: {
        name: { before: current.name, after: values.name },
        modules: { before: current.modules, after: values.modules },
        businessType: {
          before: current.businessType,
          after: values.businessType,
        },
      },
    });
    return { ok: true, id };
  });
}

// One switch of the resources screen: turns a single module on or off,
// keeping the others as they are. Like updateClinic, nothing is deleted.
export async function setClinicModule(
  id: string,
  key: ClinicModule,
  on: boolean,
  actorUserId: string,
): Promise<{ ok: boolean }> {
  if (!UUID_PATTERN.test(id)) return { ok: false };
  return platformDb.transaction(async (tx) => {
    const [current] = await tx
      .select({ modules: clinics.modules })
      .from(clinics)
      .where(eq(clinics.id, id))
      .limit(1)
      .for("update");
    if (!current) return { ok: false };
    const next = modulesSchema.parse(
      on
        ? [...current.modules, key]
        : current.modules.filter((item) => item !== key),
    );
    if (next.join() === current.modules.join()) return { ok: true };
    await tx
      .update(clinics)
      .set({ modules: next, updatedAt: new Date() })
      .where(eq(clinics.id, id));
    await tx.insert(auditLogs).values({
      clinicId: id,
      actorType: "admin",
      actorUserId,
      action: "clinic.updated",
      entityType: "clinic",
      entityId: id,
      changes: { modules: { before: current.modules, after: next } },
    });
    return { ok: true };
  });
}

// Root's "entra na média" switch: a test account stays out of the anonymous
// monthly averages (migration 0053).
export async function setClinicInBenchmarks(
  id: string,
  inBenchmarks: boolean,
  actorUserId: string,
): Promise<{ ok: boolean }> {
  if (!UUID_PATTERN.test(id)) return { ok: false };
  return platformDb.transaction(async (tx) => {
    const updated = await tx
      .update(clinics)
      .set({ inBenchmarks })
      .where(eq(clinics.id, id))
      .returning({ id: clinics.id });
    if (updated.length === 0) return { ok: false };
    await tx.insert(auditLogs).values({
      clinicId: id,
      actorType: "admin",
      actorUserId,
      action: inBenchmarks ? "clinic.benchmarks_on" : "clinic.benchmarks_off",
      entityType: "clinic",
      entityId: id,
    });
    return { ok: true };
  });
}

export async function setClinicActive(
  id: string,
  isActive: boolean,
  actorUserId: string,
): Promise<{ ok: boolean }> {
  if (!UUID_PATTERN.test(id)) return { ok: false };
  return platformDb.transaction(async (tx) => {
    const updated = await tx
      .update(clinics)
      .set({ isActive })
      .where(eq(clinics.id, id))
      .returning({ id: clinics.id });
    if (updated.length === 0) return { ok: false };
    await tx.insert(auditLogs).values({
      clinicId: id,
      actorType: "admin",
      actorUserId,
      action: isActive ? "clinic.activated" : "clinic.deactivated",
      entityType: "clinic",
      entityId: id,
    });
    return { ok: true };
  });
}
