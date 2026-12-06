// The patient's timeline in the panel: one line per appointment, anamnesis,
// note or payment. Pure, so the ordering is tested without a database. Titles
// and details never carry clinical text.

export const TIMELINE_KINDS = [
  "appointment",
  "anamnesis",
  "note",
  "payment",
] as const;

export type TimelineKind = (typeof TIMELINE_KINDS)[number];

export type TimelineItem = {
  kind: TimelineKind;
  id: string;
  // The day it happened (YYYY-MM-DD, clinic time).
  on: string;
  // Orders items of the same day.
  at: Date;
  title: string;
  detail: string | null;
  href: string | null;
};

export function mergeTimeline(
  groups: TimelineItem[][],
  kind: TimelineKind | null,
  limit: number,
): TimelineItem[] {
  return groups
    .flat()
    .filter((item) => kind === null || item.kind === kind)
    .sort((a, b) => b.on.localeCompare(a.on) || b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}
