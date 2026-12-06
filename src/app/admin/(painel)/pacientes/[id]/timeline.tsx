import type { Route } from "next";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { moduleActive, requireAdmin } from "@/modules/auth/session";
import { getTimeline } from "@/modules/clinical-notes/timeline";
import type { TimelineKind } from "@/modules/clinical-notes/timeline-merge";

import { formatDate } from "../format";

const LIMIT = 100;

// The filter of the timeline, as it goes in the URL (only the kind).
export const TIMELINE_FILTERS = {
  atendimentos: "appointment",
  anamneses: "anamnesis",
  evolucoes: "note",
  pagamentos: "payment",
} as const satisfies Record<string, TimelineKind>;

export type TimelineFilter = keyof typeof TIMELINE_FILTERS;

const FILTER_LABELS: Record<TimelineFilter, string> = {
  atendimentos: "Atendimentos",
  anamneses: "Anamneses",
  evolucoes: "Evoluções",
  pagamentos: "Pagamentos",
};

const KIND_LABELS: Record<TimelineKind, string> = {
  appointment: "Atendimento",
  anamnesis: "Anamnese",
  note: "Evolução",
  payment: "Pagamento",
};

export function timelineFilterOf(value: unknown): TimelineFilter | null {
  return typeof value === "string" && Object.hasOwn(TIMELINE_FILTERS, value)
    ? (value as TimelineFilter)
    : null;
}

// Everything of the patient by date, with a filter. Renders nothing while the
// clinical module is off.
export async function Timeline({
  patientId,
  filter,
}: {
  patientId: string;
  filter: TimelineFilter | null;
}) {
  const session = await requireAdmin();
  const finance = moduleActive(session, "finance");
  const active = filter === "pagamentos" && !finance ? null : filter;
  const items = await getTimeline(session.clinicId, patientId, {
    kind: active ? TIMELINE_FILTERS[active] : null,
    finance,
    limit: LIMIT,
  });
  if (!items) return null;
  const base = `/admin/pacientes/${patientId}`;
  const filters = (Object.keys(FILTER_LABELS) as TimelineFilter[]).filter(
    (key) => key !== "pagamentos" || finance,
  );

  return (
    <section aria-labelledby="linha-do-tempo" className="grid gap-4">
      <h2 id="linha-do-tempo" className="font-heading text-lg font-bold">
        Linha do tempo
      </h2>
      <nav aria-label="Filtrar a linha do tempo">
        <ul className="flex flex-wrap gap-2">
          {[null, ...filters].map((key) => (
            <li key={key ?? "tudo"}>
              <Link
                href={
                  (key
                    ? `${base}?linha=${key}#linha-do-tempo`
                    : `${base}#linha-do-tempo`) as Route
                }
                scroll={false}
                aria-current={key === active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  key === active &&
                    "border-primary bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                {key ? FILTER_LABELS[key] : "Tudo"}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {items.length === 0 ? (
        <p className="text-muted-foreground">Nada por aqui ainda.</p>
      ) : (
        <ol className="grid gap-2">
          {items.map((item) => {
            const content = (
              <>
                <span className="font-medium">{formatDate(item.on)}</span>
                <span className="text-sm text-muted-foreground">
                  {KIND_LABELS[item.kind]}
                </span>
                <span className="min-w-0 break-words">{item.title}</span>
                {item.detail ? (
                  <span className="text-sm text-muted-foreground">
                    {item.detail}
                  </span>
                ) : null}
              </>
            );
            const className =
              "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card px-4 py-3";
            return (
              <li key={`${item.kind}-${item.id}`}>
                {item.href ? (
                  <Link
                    href={item.href as Route}
                    className={cn(
                      className,
                      "outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    )}
                  >
                    {content}
                  </Link>
                ) : (
                  <div className={className}>{content}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {items.length === LIMIT ? (
        <p className="text-sm text-muted-foreground">
          Mostrando os {LIMIT} mais recentes.
        </p>
      ) : null}
    </section>
  );
}
