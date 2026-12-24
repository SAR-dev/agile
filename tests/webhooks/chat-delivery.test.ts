import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { encryptSecret } from "@/lib/auth/crypto";
import { deliverById } from "@/lib/webhooks/deliver";
import { signPayload } from "@/lib/webhooks/service";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
// DNS is not available to every test runner; the URL guard has its own tests.
vi.mock("@/lib/webhooks/url-guard", () => ({
  validateWebhookUrl: async (url: string) => ({ url, hostname: new URL(url).hostname, address: "93.184.216.34", family: 4 }),
}));
vi.mock("@/lib/webhooks/emit", () => ({ enqueueDelivery: async () => undefined, emitWebhookEvent: async () => undefined }));

beforeEach(async () => {
  await resetTestDb();
});

async function queueDelivery(url: string, event: string, payload: Record<string, unknown>) {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const [subscription] = await db
    .insert(webhookSubscriptions)
    .values({ workspaceId: workspace.id, url, events: ["*"], secret: encryptSecret("signing-secret"), createdBy: owner.id })
    .returning();
  const [delivery] = await db
    .insert(webhookDeliveries)
    .values({ subscriptionId: subscription?.id ?? "", workspaceId: workspace.id, event, payload, status: "pending" })
    .returning();
  return { deliveryId: delivery?.id ?? "", workspaceId: workspace.id };
}

describe("chat webhook delivery (G11)", () => {
  it("sends Slack the message shape it requires, still HMAC-signed over the body actually sent", async () => {
    const { deliveryId } = await queueDelivery("https://hooks.slack.com/services/T/B/X", "ticket.created", {
      key: "ENG-3",
      title: "Ship it",
    });
    const sent = { body: "", headers: {} as Record<string, string> };
    const view = await deliverById(deliveryId, async (_target, body, headers) => {
      sent.body = body;
      sent.headers = headers;
      return { status: 200 };
    });
    expect(view.status).toBe("delivered");
    expect(JSON.parse(sent.body)).toEqual({ text: "[Agile] ticket.created · ENG-3 · Ship it" });
    expect(sent.headers["x-agile-signature"]).toBe(`sha256=${signPayload("signing-secret", sent.body)}`);
  });

  it("keeps the standard envelope for every other URL", async () => {
    const { deliveryId, workspaceId } = await queueDelivery("https://example.com/hook", "ticket.created", { key: "ENG-3" });
    let body = "";
    await deliverById(deliveryId, async (_target, sentBody) => {
      body = sentBody;
      return { status: 200 };
    });
    expect(JSON.parse(body)).toMatchObject({ event: "ticket.created", deliveryId, workspaceId, data: { key: "ENG-3" } });
  });
});
