import type { EmailMessage } from "./index";

export type LoginCodeEmailInput = {
  code: string;
  magicLink: string;
  expiresInMinutes: number;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Plain-text and HTML versions of the passwordless sign-in email. */
export function loginCodeEmail(input: LoginCodeEmailInput): EmailMessage {
  const code = escapeHtml(input.code);
  const link = escapeHtml(input.magicLink);
  const minutes = escapeHtml(String(input.expiresInMinutes));

  return {
    subject: "Your sign-in code",
    text: [
      `Your sign-in code is ${input.code}.`,
      "",
      `It expires in ${input.expiresInMinutes} minutes and can be used once.`,
      "",
      `Or sign in with this link: ${input.magicLink}`,
      "",
      "If you did not request this email, you can safely ignore it.",
      "",
    ].join("\n"),
    html: [
      '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
      "<p>Your sign-in code is</p>",
      `<p style="font-size: 24px; letter-spacing: 4px; font-family: monospace;">${code}</p>`,
      `<p>It expires in ${minutes} minutes and can be used once.</p>`,
      `<p>Or sign in with this <a href="${link}">link</a>.</p>`,
      "<p>If you did not request this email, you can safely ignore it.</p>",
      "</div>",
      "",
    ].join("\n"),
  };
}
