import type { RowTone } from "@/components/ui/row-tone";

/**
 * Attribute highlighting for the tickets table (D8): one tone per row, most
 * severe first — overdue beats blocked beats due-soon beats unassigned.
 * Due-soon mirrors the D7 alert window (due today or tomorrow). Completed
 * tickets are never highlighted. Pure: pass today's ISO date explicitly.
 */

export type ToneTicket = {
  dueDate: string | null;
  category: string;
  assignee: { id: string } | null;
  blocked: boolean;
};

function addDaysISO(iso: string, days: number): string {
  const date = new Date(Date.parse(`${iso}T00:00:00Z`));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function rowToneForTicket(ticket: ToneTicket, todayISO: string): RowTone {
  if (ticket.category === "done") return "none";
  if (ticket.dueDate && ticket.dueDate < todayISO) return "overdue";
  if (ticket.blocked) return "blocked";
  if (ticket.dueDate && ticket.dueDate <= addDaysISO(todayISO, 1)) return "due-soon";
  if (!ticket.assignee) return "unassigned";
  return "none";
}

/** Tones actually present in a row set, in legend order (for RowToneLegend). */
export function tonesPresent(tickets: readonly ToneTicket[], todayISO: string): Exclude<RowTone, "none">[] {
  const order: Exclude<RowTone, "none">[] = ["overdue", "due-soon", "unassigned", "blocked"];
  const found = new Set(tickets.map((ticket) => rowToneForTicket(ticket, todayISO)));
  return order.filter((tone) => found.has(tone));
}
