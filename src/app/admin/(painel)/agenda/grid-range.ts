import type { DayHours } from "@/modules/schedule/schedule";

import type { BusinessHoursInterval } from "./agenda-calendar";

// With no business hours set, the grid shows 07:00 to 20:00.
const DEFAULT_MIN_TIME = "07:00";
const DEFAULT_MAX_TIME = "20:00";

// The calendar's visible hours: the earliest start and the latest end.
// "HH:MM" strings compare correctly as text.
export function gridRange(days: DayHours[]) {
  const intervals = days.flatMap((day) => day.intervals);
  const starts = intervals.map((interval) => interval.start).sort();
  const ends = intervals.map((interval) => interval.end).sort();
  return {
    slotMinTime: starts[0] ?? DEFAULT_MIN_TIME,
    slotMaxTime: ends.at(-1) ?? DEFAULT_MAX_TIME,
  };
}

export function toBusinessHours(days: DayHours[]): BusinessHoursInterval[] {
  return days.flatMap((day) =>
    day.intervals.map((interval) => ({
      daysOfWeek: [day.weekday],
      startTime: interval.start,
      endTime: interval.end,
    })),
  );
}
