import type { Metadata } from "next";

import { requireAdmin } from "@/modules/auth/session";
import {
  getBusinessHours,
  getSlotStepMinutes,
} from "@/modules/schedule/schedule";

import { gridRange, toBusinessHours } from "../grid-range";
import { ImportFlow } from "./import-flow";

export const metadata: Metadata = { title: "Importar agenda do celular" };

// /admin/agenda/importar: brings the calendar of her phone into the agenda.
export default async function ImportAgendaPage() {
  const { clinicId } = await requireAdmin();
  const [days, slotStepMinutes] = await Promise.all([
    getBusinessHours(clinicId),
    getSlotStepMinutes(clinicId),
  ]);
  return (
    <ImportFlow
      grid={{
        ...gridRange(days),
        slotStepMinutes,
        businessHours: toBusinessHours(days),
      }}
    />
  );
}
