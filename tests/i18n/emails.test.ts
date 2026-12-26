import { describe, expect, it } from "vitest";
import { digestEmail, inviteEmail, loginCodeEmail, notificationEmail, testEmail } from "@/emails";
import type { Locale } from "@/i18n/config";

const locales = ["en", "ja"] as const satisfies readonly Locale[];

type Rendered = { subject: string; text: string; html: string };
type Builder = { name: string; render: (locale: Locale) => Rendered };

const builders: Builder[] = [
  {
    name: "sign-in code",
    render: (locale) =>
      loginCodeEmail({
        code: "123456",
        magicLink: "https://app.test/api/auth/magic?token=abc",
        expiresInMinutes: 10,
        locale,
      }),
  },
  {
    name: "invite",
    render: (locale) =>
      inviteEmail({
        workspaceName: "Acme",
        inviterName: "Ada",
        inviteUrl: "https://app.test/invite/token",
        expiresInDays: 7,
        locale,
      }),
  },
  {
    name: "notification",
    render: (locale) =>
      notificationEmail({
        actorName: "Ada",
        type: "mentioned",
        ticketKey: "ENG-1",
        ticketTitle: "Fix the thing",
        pageTitle: null,
        excerpt: "Please review",
        href: "/w/acme/tickets/ENG-1",
        locale,
      }),
  },
  {
    name: "digest",
    render: (locale) =>
      digestEmail({
        items: [
          { actorName: "Ada", type: "assigned", target: "ENG-1 Fix the thing", href: "/w/acme/tickets/ENG-1" },
          { actorName: "Bob", type: "page_commented", target: "Onboarding", href: "/w/acme/wiki/WIKI/page-1" },
        ],
        total: 5,
        inboxHref: "/w/acme/notifications",
        locale,
      }),
  },
  { name: "test", render: (locale) => testEmail(locale) },
];

const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;

function expectNoLeaks(rendered: Rendered): void {
  const output = `${rendered.subject}\n${rendered.text}\n${rendered.html}`;
  expect(output).not.toMatch(/\{[^}\n]+\}/);
  expect(output).not.toContain("emails.");
}

describe("email templates", () => {
  for (const builder of builders) {
    describe(builder.name, () => {
      it("renders a non-empty subject in every locale", () => {
        for (const locale of locales) expect(builder.render(locale).subject.trim(), locale).not.toBe("");
      });

      it("translates both the text and HTML parts into Japanese", () => {
        const en = builder.render("en");
        const ja = builder.render("ja");
        expect(ja.subject).not.toBe(en.subject);
        expect(ja.text).not.toBe(en.text);
        expect(ja.html).not.toBe(en.html);
        expect(ja.text).toMatch(JAPANESE);
        expect(ja.html).toMatch(JAPANESE);
      });

      it("leaves no placeholder or message key behind", () => {
        for (const locale of locales) expectNoLeaks(builder.render(locale));
      });
    });
  }
});
