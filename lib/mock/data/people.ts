import type { Person } from "@/lib/mock/types";

export const PEOPLE: Person[] = [
  { id: "u1", name: "Rafi Sayed", email: "rafi@example.test", avatarUrl: null, systemRole: "admin" },
  { id: "u2", name: "Ana Novak", email: "ana@example.test", avatarUrl: null },
  { id: "u3", name: "Kenji Tanaka", email: "kenji@example.test", avatarUrl: null },
  { id: "u4", name: "Jo Lee", email: "jo@example.test", avatarUrl: null },
  { id: "u5", name: "Mira Patel", email: "mira@example.test", avatarUrl: null },
];

export const CURRENT_USER = PEOPLE[0];
