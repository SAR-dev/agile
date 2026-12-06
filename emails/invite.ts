import type { EmailMessage } from "./index";

export type InviteEmailInput = {
  workspaceName: string;
  inviterName: string;
  inviteUrl: string;
  expiresInDays: number;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Plain-text and HTML versions of the workspace invitation email. */
export function inviteEmail(input: InviteEmailInput): EmailMessage {
  const workspace = escapeHtml(input.workspaceName);
  const inviter = escapeHtml(input.inviterName);
  const url = escapeHtml(input.inviteUrl);
  const days = escapeHtml(String(input.expiresInDays));

  return {
    subject: `Invitation to ${input.workspaceName}`,
    text: [
      `${input.inviterName} invited you to join ${input.workspaceName}.`,
      "",
      `Open this link to accept the invitation: ${input.inviteUrl}`,
      "",
      `The link expires in ${input.expiresInDays} days and can be used once.`,
      "",
      "If you were not expecting this invitation, you can safely ignore this email.",
      "",
    ].join("\n"),
    html: [
      '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
      `<p><strong>${inviter}</strong> invited you to join <strong>${workspace}</strong>.</p>`,
      `<p><a href="${url}">Accept the invitation</a></p>`,
      `<p>The link expires in ${days} days and can be used once.</p>`,
      "<p>If you were not expecting this invitation, you can safely ignore this email.</p>",
      "</div>",
      "",
    ].join("\n"),
  };
}
