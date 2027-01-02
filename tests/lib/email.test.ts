import { describe, expect, it } from "vitest";
import { sendInviteEmail, sendLoginCodeEmail, sendNotificationEmail, sendRawEmail, sendTestEmail } from "@/lib/email";

/** Sends through the local Mailpit catcher: no external service is contacted. */
const to = "user@example.test";

describe("email delivery", () => {
  it("accepts each rendered template", async () => {
    expect(
      await sendLoginCodeEmail(to, {
        code: "424242",
        magicLink: "http://localhost:4000/auth/magic/token",
        expiresInMinutes: 10,
        locale: "en",
      }),
    ).toBe(true);
    expect(
      await sendInviteEmail(to, {
        workspaceName: "Acme",
        inviterName: "Ada",
        inviteUrl: "http://localhost:4000/invite/token",
        expiresInDays: 7,
        locale: "en",
      }),
    ).toBe(true);
    expect(
      await sendNotificationEmail(to, {
        actorName: "Ada",
        type: "ticket_commented",
        ticketKey: "ENG-1",
        ticketTitle: "Fix login",
        pageTitle: null,
        excerpt: "Looks good",
        href: "http://localhost:4000/w/demo/tickets/ENG-1",
        locale: "en",
      }),
    ).toBe(true);
    expect(await sendTestEmail({ email: to }, "ja")).toBe(true);
    expect(await sendRawEmail(to, { subject: "Raw", text: "Body", html: "<p>Body</p>" })).toBe(true);
  });

  it("returns false instead of throwing when the recipient address is invalid", async () => {
    expect(await sendRawEmail("not-an-address", { subject: "Raw", text: "Body", html: "<p>Body</p>" })).toBe(false);
  });
});
