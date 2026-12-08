export type AnnouncementKind = "info" | "warning" | "maintenance";

/** Strip colors per kind. Shared by the live banner and the admin composer preview. */
export function announcementToneClass(kind: AnnouncementKind): string {
  if (kind === "maintenance") return "bg-muted text-muted-foreground";
  if (kind === "warning") return "bg-danger-subtle text-danger-strong";
  return "bg-primary-subtle text-primary-strong";
}

export const ANNOUNCEMENT_KIND_LABEL: Record<AnnouncementKind, string> = {
  info: "Info",
  warning: "Warning",
  maintenance: "Maintenance",
};
