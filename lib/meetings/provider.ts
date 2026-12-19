/**
 * Live-meeting provider detection from a meeting link. Pure and offline: it
 * never fetches the URL, and it only trusts an exact hostname or a real
 * subdomain, so `zoom.us.evil.example` is not Zoom.
 */

export const MEETING_PROVIDERS = ["zoom", "google-meet", "teams", "other"] as const;
export type MeetingProvider = (typeof MEETING_PROVIDERS)[number];

/** Message key (under `meetings`) for each provider label. */
export const PROVIDER_LABEL_KEYS: Record<MeetingProvider, string> = {
  zoom: "providerZoom",
  "google-meet": "providerGoogleMeet",
  teams: "providerTeams",
  other: "providerOther",
};

/**
 * The provider behind a link, or null when there is no link or it is not a URL.
 * The scheme is not enforced here - the form schema keeps links https-only.
 */
export function meetingProvider(url: string | null | undefined): MeetingProvider | null {
  if (!url?.trim()) return null;
  let hostname: string;
  try {
    hostname = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
  const matches = (domain: string) => hostname === domain || hostname.endsWith(`.${domain}`);
  if (matches("zoom.us")) return "zoom";
  if (matches("meet.google.com")) return "google-meet";
  if (matches("teams.microsoft.com") || matches("teams.live.com")) return "teams";
  return "other";
}
