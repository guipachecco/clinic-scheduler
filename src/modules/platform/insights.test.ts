import { describe, expect, it } from "vitest";

import {
  buildAlerts,
  clinicFunnel,
  clinicMargins,
  setupScore,
  setupSteps,
  type AlertInput,
} from "./insights";

const NOW = new Date("2026-11-29T15:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const emptySetup = {
  whatsappPhone: null,
  logoMediaId: null,
  coverMediaId: null,
  headline: null,
  about: null,
  onlineBookingEnabled: false,
};
const fullUsage = {
  services: 3,
  professionals: 1,
  appointments: 10,
  mercadoPago: false,
  asaas: true,
};

const base: AlertInput = {
  now: NOW,
  today: "2026-11-29",
  clinics: [],
  openIncome: [],
  whatsapp: { sent: 0, failed: 0 },
  errors24h: 0,
  unresolvedTickets: 0,
};

describe("setup score", () => {
  it("is 0 for a clinic that did nothing and 100 when all is done", () => {
    expect(setupScore(setupSteps(emptySetup, undefined))).toBe(0);
    const full = {
      whatsappPhone: "48999990000",
      logoMediaId: "x",
      coverMediaId: null,
      headline: "Oi",
      about: null,
      onlineBookingEnabled: true,
    };
    expect(setupScore(setupSteps(full, fullUsage))).toBe(100);
  });

  it("counts half when half the steps are done", () => {
    const half = { ...emptySetup, whatsappPhone: "1", about: " texto " };
    const usage = { ...fullUsage, appointments: 0, asaas: false };
    expect(setupScore(setupSteps(half, usage))).toBe(50);
  });
});

describe("alerts", () => {
  it("says nothing when all is well", () => {
    expect(buildAlerts(base)).toEqual([]);
  });

  it("flags overdue fees, not the ones due today", () => {
    const alerts = buildAlerts({
      ...base,
      openIncome: [
        { description: "Clínica A", amountCents: 9900, dueOn: "2026-11-20" },
        { description: "Clínica B", amountCents: 9900, dueOn: "2026-11-29" },
      ],
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      tone: "danger",
      title: "1 mensalidade atrasada",
    });
    expect(alerts[0]!.detail).toContain("R$ 99,00");
  });

  it("flags idle active clinics only", () => {
    const alerts = buildAlerts({
      ...base,
      clinics: [
        {
          id: "a",
          name: "A",
          isActive: true,
          createdAt: daysAgo(90),
          lastActivityAt: daysAgo(20),
        },
        {
          id: "b",
          name: "B",
          isActive: true,
          createdAt: daysAgo(90),
          lastActivityAt: daysAgo(2),
        },
        {
          id: "c",
          name: "C",
          isActive: false,
          createdAt: daysAgo(90),
          lastActivityAt: null,
        },
        {
          id: "d",
          name: "D",
          isActive: true,
          createdAt: daysAgo(3),
          lastActivityAt: null,
        },
      ],
    });
    expect(alerts.map((a) => a.title)).toEqual(["A parada"]);
  });

  it("flags WhatsApp only when failures are many and frequent", () => {
    expect(
      buildAlerts({ ...base, whatsapp: { sent: 1000, failed: 6 } }),
    ).toEqual([]);
    expect(
      buildAlerts({ ...base, whatsapp: { sent: 20, failed: 6 } })[0]?.title,
    ).toBe("WhatsApp falhando");
  });

  it("puts danger before warning before info", () => {
    const tones = buildAlerts({
      ...base,
      unresolvedTickets: 2,
      errors24h: 1,
      openIncome: [{ description: "X", amountCents: 1, dueOn: "2026-01-01" }],
    }).map((a) => a.tone);
    expect(tones).toEqual(["danger", "warning", "info"]);
  });
});

describe("margins and funnel", () => {
  it("subtracts R$ 0,17 per message, worst first", () => {
    const rows = clinicMargins(
      [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
      new Map([["a", 9900]]),
      new Map([
        ["a", 100],
        ["b", 10],
      ]),
    );
    expect(rows.map((r) => [r.name, r.marginCents])).toEqual([
      ["B", -170],
      ["A", 8200],
    ]);
  });

  it("narrows step by step", () => {
    const page = { ...emptySetup, headline: "Oi", logoMediaId: "x" };
    const steps = clinicFunnel(
      [
        { id: "a", ...page },
        { id: "b", ...page },
        { id: "c", ...emptySetup },
      ],
      new Map([
        ["a", fullUsage],
        ["b", { ...fullUsage, appointments: 0 }],
        ["c", fullUsage],
      ]),
      new Set(["a"]),
    );
    expect(steps.map((s) => s.count)).toEqual([3, 3, 2, 1, 1]);
  });
});
