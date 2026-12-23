import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

/** Only web addresses: anything else (`javascript:` and the like) must never become a link. */
export function isWebLink(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export const profileDetailsSchema = z.object({
  jobTitle: text(80),
  bio: text(500),
  team: text(80),
  location: text(80),
  skills: z.array(text(40).min(1)).max(20),
  links: z.array(text(200).refine(isWebLink)).max(5),
});

export type ProfileDetails = z.infer<typeof profileDetailsSchema>;

/**
 * What a profile save may write. The title (`jobTitle`) is assigned by a system admin
 * on /admin/users, so it is never part of the caller's own edit.
 */
export function editableProfileFields(data: ProfileDetails): Omit<ProfileDetails, "jobTitle"> {
  const { jobTitle: _title, ...editable } = data;
  return editable;
}
