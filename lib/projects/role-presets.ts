import type { ProjectRole } from "@/lib/permissions/can";

/**
 * One-click project role presets (E4), client-safe pure definitions:
 * - `open`: unrestricted — every workspace member can access.
 * - `core-team`: restricted to listed leads only (plus implicit owners).
 * - `stakeholders`: restricted; leads plus every other non-owner member as viewer.
 * The current preset of a project is derived from its switch and rows (see
 * below); anything else reads as `custom`.
 */
export const ROLE_PRESETS = ["open", "core-team", "stakeholders"] as const;
export type RolePreset = (typeof ROLE_PRESETS)[number];
export type DerivedPreset = RolePreset | "custom";

export type PresetPerson = { id: string; role: "owner" | "member" };
export type PresetRow = { userId: string; role: ProjectRole };

/** The rows a preset wants, given who exists. Owners are implicit and never listed. */
export function desiredRowsForPreset(
  preset: RolePreset,
  current: readonly PresetRow[],
  people: readonly PresetPerson[],
  primaryLeadId: string | null,
  actorId: string,
): Map<string, ProjectRole> {
  const desired = new Map<string, ProjectRole>();
  if (preset === "open") return desired;
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const leads = new Set<string>();
  for (const row of current) {
    if (row.role === "lead" && peopleById.get(row.userId)?.role !== "owner") leads.add(row.userId);
  }
  if (primaryLeadId && peopleById.get(primaryLeadId)?.role !== "owner") leads.add(primaryLeadId);
  if (leads.size === 0) {
    // A restricted preset must end with a listed lead: the applying user is
    // one (they passed project:update), unless they are an implicit owner.
    if (peopleById.get(actorId)?.role !== "owner") leads.add(actorId);
  }
  for (const leadId of leads) desired.set(leadId, "lead");
  if (preset === "stakeholders") {
    for (const person of people) {
      if (person.role !== "owner" && !desired.has(person.id)) desired.set(person.id, "viewer");
    }
  }
  return desired;
}

/** Labels a project's current switch and rows as a preset name, or `custom` when they match none. */
export function deriveRolePreset(
  restricted: boolean,
  rows: readonly PresetRow[],
  people: readonly PresetPerson[],
  primaryLeadId: string | null,
): DerivedPreset {
  // Listed leads change nothing for others on an open project.
  if (!restricted) return rows.every((row) => row.role === "lead") ? "open" : "custom";
  const presets: RolePreset[] = ["core-team", "stakeholders"];
  for (const preset of presets) {
    const desired = desiredRowsForPreset(
      preset,
      rows,
      people,
      primaryLeadId,
      // Actor only matters when no lead exists, which cannot match `rows` sensibly.
      rows.find((row) => row.role === "lead")?.userId ?? "",
    );
    if (desired.size !== rows.length) continue;
    const byUser = new Map(rows.map((row) => [row.userId, row.role]));
    if ([...desired.entries()].every(([userId, role]) => byUser.get(userId) === role)) return preset;
  }
  return "custom";
}
