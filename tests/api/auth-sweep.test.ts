import { describe, expect, it, vi } from "vitest";
import { POST as imageTestPost } from "@/app/api/admin/image-test/route";
import { GET as downloadAiFile } from "@/app/api/ai-chat-files/[id]/download/route";
import { GET as downloadAttachment } from "@/app/api/attachments/[id]/download/route";
import { POST as confirm2fa } from "@/app/api/auth/2fa/confirm/route";
import { POST as disable2fa } from "@/app/api/auth/2fa/disable/route";
import { POST as regenerate2fa } from "@/app/api/auth/2fa/regenerate/route";
import { POST as setup2fa } from "@/app/api/auth/2fa/setup/route";
import { POST as verify2fa } from "@/app/api/auth/2fa/verify/route";
import { POST as invitePost } from "@/app/api/auth/invite/route";
import { POST as loginCode } from "@/app/api/auth/login-code/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as magic } from "@/app/api/auth/magic/route";
import { GET as oidcCallback } from "@/app/api/auth/oidc/callback/route";
import { GET as oidcLogin } from "@/app/api/auth/oidc/login/route";
import { POST as recoveryCode } from "@/app/api/auth/recovery-code/route";
import { POST as resend } from "@/app/api/auth/resend/route";
import { GET as sessions } from "@/app/api/auth/sessions/route";
import { POST as verifyCode } from "@/app/api/auth/verify-code/route";
import { GET as diagramsConfig } from "@/app/api/diagrams/config/route";
import { GET as feed } from "@/app/api/feed/[token]/route";
import { POST as postIntegration } from "@/app/api/integrations/[provider]/route";
import { GET as stream } from "@/app/api/notifications/stream/route";
import { GET as getProjectIcon } from "@/app/api/projects/[id]/icon/route";
import { POST as projectChat } from "@/app/api/projects/chat/route";
import { GET as getAvatar } from "@/app/api/users/[userId]/avatar/route";
import { GET as getTickets } from "@/app/api/v1/workspaces/[ws]/projects/[key]/tickets/route";
import { POST as createProject, GET as listProjects } from "@/app/api/v1/workspaces/[ws]/projects/route";
import { GET as searchV1 } from "@/app/api/v1/workspaces/[ws]/search/route";
import { GET as getTicketV1 } from "@/app/api/v1/workspaces/[ws]/tickets/[ticketKey]/route";
import { GET as getSpacesV1 } from "@/app/api/v1/workspaces/[ws]/wiki/spaces/route";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));

const U = "00000000-0000-4000-8000-000000000001";
const req = (method = "GET", url = "http://localhost/api/v1/workspaces/demo/projects") =>
  new Request(url, { method, headers: { Origin: "http://localhost" } });
const ctx = () => Promise.resolve({ ws: "demo", id: U, provider: "github", token: "t", ticketKey: "ENG-1", userId: U });

type Handler = (request: Request, context?: { params: Promise<Record<string, string>> }) => Promise<Response>;

const PROTECTED: Array<[string, Handler, string?]> = [
  ["image-test POST", imageTestPost as unknown as Handler],
  ["downloadAiFile", downloadAiFile as unknown as Handler, "GET"],
  ["downloadAttachment", downloadAttachment as unknown as Handler, "GET"],
  ["confirm2fa", confirm2fa as unknown as Handler, "POST"],
  ["disable2fa", disable2fa as unknown as Handler, "POST"],
  ["regenerate2fa", regenerate2fa as unknown as Handler, "POST"],
  ["setup2fa", setup2fa as unknown as Handler, "POST"],
  ["verify2fa", verify2fa as unknown as Handler, "POST"],
  ["invitePost", invitePost as unknown as Handler, "POST"],
  ["loginCode", loginCode as unknown as Handler, "POST"],
  ["logout", logout as unknown as Handler, "POST"],
  ["magic", magic as unknown as Handler],
  ["oidcCallback", oidcCallback as unknown as Handler],
  ["oidcLogin", oidcLogin as unknown as Handler],
  ["recoveryCode", recoveryCode as unknown as Handler, "POST"],
  ["resend", resend as unknown as Handler, "POST"],
  ["sessions", sessions as unknown as Handler],
  ["verifyCode", verifyCode as unknown as Handler, "POST"],
  ["feed", feed as unknown as Handler],
  ["postIntegration", postIntegration as unknown as Handler, "POST"],
  ["stream", stream as unknown as Handler],
  ["getProjectIcon", getProjectIcon as unknown as Handler],
  ["projectChat", projectChat as unknown as Handler, "POST"],
  ["getAvatar", getAvatar as unknown as Handler],
  ["listProjects", listProjects as unknown as Handler],
  ["createProject", createProject as unknown as Handler, "POST"],
  ["getTickets", getTickets as unknown as Handler],
  ["searchV1", searchV1 as unknown as Handler],
  ["getTicketV1", getTicketV1 as unknown as Handler],
  ["getSpacesV1", getSpacesV1 as unknown as Handler],
];

describe("API route authentication sweep", () => {
  it("rejects unauthenticated requests on protected handlers", async () => {
    let checked = 0;
    for (const [name, handler, method] of PROTECTED) {
      if (typeof handler !== "function") continue;
      const response = await handler(req(method ?? "GET"), { params: ctx() });
      expect([307, 400, 401, 403, 404], name).toContain(response.status);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(25);
  });

  it("refuses diagrams config without a session", async () => {
    const response = await (diagramsConfig as unknown as Handler)(req());
    expect(response.status).toBe(401);
  });
});
