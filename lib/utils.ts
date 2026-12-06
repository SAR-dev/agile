import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Issue keys are always rendered KEY-number. Never build them by hand elsewhere. */
export function formatIssueKey(projectKey: string, number: number) {
  return `${projectKey}-${number}`;
}
