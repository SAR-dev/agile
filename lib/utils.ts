import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Ticket keys are always rendered KEY-number. Never build them by hand elsewhere. */
export function formatTicketKey(projectKey: string, number: number) {
  return `${projectKey}-${number}`;
}

/** Parse `ENG-42` without building ticket keys by hand. Returns null for malformed input. */
export function parseTicketKey(value: string): { projectKey: string; number: number } | null {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(value.trim().toUpperCase());
  if (!match) return null;
  return { projectKey: match[1], number: Number(match[2]) };
}
