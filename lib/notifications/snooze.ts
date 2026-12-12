/**
 * Snooze preset resolution (B2): pure date math over the Wave 0 SnoozeMenu
 * choices, in the user's local time. `later-today` means 17:00 today, or
 * tomorrow 09:00 once that has passed.
 */

export type SnoozeChoice = { preset: "later-today" | "tomorrow" | "next-week" } | { preset: "custom"; until: string };

function atLocal(from: Date, dayOffset: number, hour: number): Date {
  const date = new Date(from.getTime());
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, 0, 0, 0);
  return date;
}

export function computeSnoozeUntil(choice: SnoozeChoice, from = new Date()): Date | null {
  switch (choice.preset) {
    case "later-today": {
      const today = atLocal(from, 0, 17);
      return today.getTime() > from.getTime() ? today : atLocal(from, 1, 9);
    }
    case "tomorrow":
      return atLocal(from, 1, 9);
    case "next-week":
      return atLocal(from, 7, 9);
    case "custom": {
      const parsed = new Date(choice.until);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
  }
}
