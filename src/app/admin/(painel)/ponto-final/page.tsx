import { DateTime } from "luxon";
import type { Metadata } from "next";

import { moduleActive, requireAdmin } from "@/modules/auth/session";
import { closingStep, drawerCash } from "@/modules/dashboard/closing";
import {
  clientsWithNextVisit,
  getPanelHome,
} from "@/modules/dashboard/dashboard";
import { getDayClosing } from "@/modules/dashboard/day-closings";
import { isIncome, listCash } from "@/modules/finance/reports";
import { listDayReminders } from "@/modules/reminders/manual";
import { formatLocal, todayLocal } from "@/modules/schedule/time";

import { loadAppointmentView } from "../agenda/appointment-view";
import { money } from "../financeiro/ui";
import { DayClose, type ClosingItem } from "./day-close";

export const metadata: Metadata = { title: "Ponto final do dia" };

const weekday = (date: DateTime) =>
  date
    .setLocale("pt-BR")
    .toFormat("cccc")
    .replace(/^./, (c) => c.toUpperCase());

// The end of the working day: who came, what was paid, whether the drawer
// matches and whether tomorrow is warned, all solved right here.
export default async function DayClosePage() {
  const session = await requireAdmin();
  const { clinicId } = session;
  const now = new Date();
  const today = todayLocal();
  const tomorrow = DateTime.fromISO(today).plus({ days: 1 }).toISODate()!;
  const finance = moduleActive(session, "finance");
  const [home, cash, closing] = await Promise.all([
    getPanelHome(clinicId, now),
    finance ? listCash(clinicId, { from: today, to: tomorrow }) : [],
    getDayClosing(clinicId, today),
  ]);

  const items: ClosingItem[] = [];
  // shortcut: one full read per appointment, one at a time; a day has a few
  // dozen at most. Batch it if a clinic outgrows that.
  for (const item of home.today.items) {
    if (item.status === "cancelled") continue;
    const view = await loadAppointmentView(session, item.id, now);
    if (!view) continue;
    const { receipt } = view.billing ?? { receipt: null };
    const owes =
      view.sessionInstallment !== null || (view.receivable && !receipt);
    items.push({
      id: item.id,
      patientId: item.patientId,
      patientName: item.patientName,
      patientPhotoId: view.appointment.patientPhotoId,
      time: formatLocal(item.startsAt, "HH:mm"),
      service: item.serviceName,
      status: item.status,
      step: closingStep(item, owes, now),
      paid: receipt
        ? { amount: money(receipt.amountCents), method: receipt.methodName }
        : null,
      // A package's session is paid on its own page.
      receive:
        view.receivable && !receipt
          ? {
              amountCents: view.billing?.servicePriceCents ?? null,
              methods: view.methods.map(({ id, name }) => ({ id, name })),
              today,
            }
          : null,
    });
  }

  const income = cash.filter(isIncome);
  const byMethod = new Map<string, number>();
  for (const { methodName, amountCents } of income)
    byMethod.set(methodName, (byMethod.get(methodName) ?? 0) + amountCents);

  const next = home.nextDayFirst;
  const nextDay =
    next && DateTime.fromJSDate(next.startsAt, { zone: home.today.zone });
  const [reminders, returning] = await Promise.all([
    nextDay ? listDayReminders(clinicId, nextDay.toISODate()!, now) : null,
    clientsWithNextVisit(
      clinicId,
      items.map((item) => item.patientId),
      now,
    ),
  ]);
  const day = DateTime.fromISO(today);

  return (
    <DayClose
      day={today}
      closing={closing}
      items={items}
      clinicName={session.clinic.name}
      dayText={`${weekday(day)}, ${day.setLocale("pt-BR").toFormat("d 'de' LLLL")}`}
      received={
        finance
          ? {
              cents: income.reduce((sum, entry) => sum + entry.amountCents, 0),
              methods: [...byMethod]
                .map(([name, cents]) => ({ name, cents }))
                .filter(({ cents }) => cents !== 0)
                .sort((a, b) => b.cents - a.cents),
            }
          : null
      }
      cashCents={drawerCash(cash)}
      returning={returning}
      next={
        nextDay
          ? {
              day:
                nextDay.toISODate() === tomorrow ? "Amanhã" : weekday(nextDay),
              items: (reminders?.items ?? []).map((item) => ({
                id: item.id,
                time: formatLocal(item.startsAt, "HH:mm"),
                name: item.patientName,
                service: item.serviceName,
                link: item.link,
                reminded: item.reminded,
              })),
            }
          : null
      }
    />
  );
}
