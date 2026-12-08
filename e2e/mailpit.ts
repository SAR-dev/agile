/** Minimal Mailpit v1 API client for e2e assertions (fields are uppercase). */
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:11125";

type Recipient = { Address: string };
type Summary = { ID: string; Created: string; Subject: string; To: Recipient[] };
type Body = { Text?: string; HTML?: string };

export type MailMessage = { summary: Summary; text: string; html: string };

export async function messages(limit = 20): Promise<Summary[]> {
  const response = await fetch(`${MAILPIT}/api/v1/messages?limit=${limit}`);
  if (!response.ok) throw new Error(`Mailpit list failed: ${response.status}`);
  return ((await response.json()) as { messages?: Summary[] }).messages ?? [];
}

async function messageById(summary: Summary): Promise<MailMessage> {
  const response = await fetch(`${MAILPIT}/api/v1/message/${encodeURIComponent(summary.ID)}`);
  if (!response.ok) throw new Error(`Mailpit message failed: ${response.status}`);
  const body = (await response.json()) as Body;
  return { summary, text: body.Text ?? "", html: body.HTML ?? "" };
}

/** Find the newest message for an address with a subject containing `needle`. */
export async function findMessage(email: string, needle: string, since: number): Promise<MailMessage | null> {
  for (const summary of await messages(50)) {
    if (new Date(summary.Created).getTime() < since) continue;
    if (!summary.To?.some((to) => to.Address.toLowerCase() === email.toLowerCase())) continue;
    if (needle && !summary.Subject?.includes(needle)) continue;
    return messageById(summary);
  }
  return null;
}

export async function waitForMessage(email: string, needle: string, since: number, timeoutMs = 30_000): Promise<MailMessage> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await findMessage(email, needle, since);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No Mailpit message for ${email} with subject "${needle}" within ${timeoutMs} ms`);
}

export function inviteTokenFrom(message: MailMessage): string | null {
  const match = /\/invite\/([A-Za-z0-9_-]+)/.exec(message.text || message.html);
  return match?.[1] ?? null;
}

export function loginCodeFrom(message: MailMessage): string | null {
  return /\b(\d{6})\b/.exec(message.text || message.html)?.[1] ?? null;
}
