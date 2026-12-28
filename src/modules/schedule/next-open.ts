import type { DateTime } from "luxon";

// The first time at or after `from` inside the clinic's opening hours, looking
// a week ahead. Unchanged when the clinic has no hours set. Blocks and
// holidays are not looked at: the form still checks them on saving.
export function nextOpenTime(
  from: DateTime,
  week: { weekday: number; intervals: { start: string; end: string }[] }[],
): DateTime {
  for (let ahead = 0; ahead <= 7; ahead++) {
    const day = from.plus({ days: ahead });
    const time = ahead === 0 ? from.toFormat("HH:mm") : "00:00";
    const open = week
      .find((hours) => hours.weekday === day.weekday % 7)
      ?.intervals.find((interval) => interval.end > time);
    if (!open) continue;
    const [hour, minute] = (open.start > time ? open.start : time)
      .split(":")
      .map(Number);
    return day.set({ hour, minute, second: 0, millisecond: 0 });
  }
  return from;
}
