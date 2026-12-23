import { describe, expect, it } from "vitest";
import { editableProfileFields, profileDetailsSchema } from "@/lib/profile/details";

describe("editableProfileFields", () => {
  it("drops the admin-assigned title and keeps everything else", () => {
    const data = profileDetailsSchema.parse({
      jobTitle: "Something a user typed",
      bio: "Builds things",
      team: "Platform",
      location: "Dhaka",
      skills: ["TypeScript"],
      links: ["https://example.com"],
    });
    const editable = editableProfileFields(data);
    expect("jobTitle" in editable).toBe(false);
    expect(editable).toMatchObject({ bio: "Builds things", team: "Platform", location: "Dhaka" });
  });
});
