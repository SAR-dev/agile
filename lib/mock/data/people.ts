import type { Person } from "@/lib/mock/types";

export const PEOPLE: Person[] = [
  { id: "u1", name: "Rafi Sayed", email: "rafi@example.test", systemRole: "admin" },
  { id: "u2", name: "Ana Novak", email: "ana@example.test" },
  { id: "u3", name: "Kenji Tanaka", email: "kenji@example.test" },
  { id: "u4", name: "Jo Lee", email: "jo@example.test" },
  { id: "u5", name: "Mira Patel", email: "mira@example.test" },
];

export const CURRENT_USER = PEOPLE[0];
