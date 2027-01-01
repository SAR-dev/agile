import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookReceipts } from "@/db/schema/api";
import { clientIp } from "@/lib/auth/http";
import { checkIpRateLimit, checkRateLimit } from "@/lib/auth/rate-limit";
import { RateLimitError } from "@/lib/errors";
import { recordDelivery } from "@/lib/integrations/delivery-log";
import { dispatchDevLinkTriggers } from "@/lib/integrations/dispatch";
import { decryptedEndpointSecret, enabledEndpointsForProvider, touchIntegrationEndpoint } from "@/lib/integrations/endpoints";
import { dispatchGenericWebhook, parseGenericPayload } from "@/lib/integrations/generic";
import { isGenericDeployment, normalizeEvent, normalizeGenericDeployment } from "@/lib/integrations/normalize";
import { storeEvent } from "@/lib/integrations/process";
import { type DeliveryOutcome, type IntegrationProvider, isIntegrationProvider } from "@/lib/integrations/providers";
import { commentOnLinkedPullRequests } from "@/lib/integrations/sync";
import { deliveryIdFor, signatureMatches } from "@/lib/integrations/verify";
import { logger } from "@/lib/logger";

type RouteContext = { params: Promise<{ provider: string }> };
type Endpoint = Awaited<ReturnType<typeof enabledEndpointsForProvider>>[number];

const MAX_BODY_BYTES = 1_048_576;

/**
 * JSON bodies, or GitHub's form-encoded default (`payload=<json>`). The
 * signature is always verified over the raw body before this runs.
 * Returns undefined when the body is not parseable.
 */
function parsePayload(contentType: string | null, rawBody: string): unknown {
  try {
    if (contentType?.toLowerCase().includes("application/x-www-form-urlencoded")) {
      const encoded = new URLSearchParams(rawBody).get("payload");
      return encoded === null ? undefined : (JSON.parse(encoded) as unknown);
    }
    return JSON.parse(rawBody) as unknown;
  } catch {
    return undefined;
  }
}

type Handled = { response: Response; outcome: DeliveryOutcome; note?: string };

async function processDelivery(
  provider: IntegrationProvider,
  endpoint: Endpoint,
  payload: unknown,
  eventName: string | null,
): Promise<Handled> {
  if (provider === "generic" && !isGenericDeployment(payload)) {
    const generic = parseGenericPayload(payload);
    if (!generic) return { response: Response.json({ ok: true, ignored: true }), outcome: "ignored" };
    const { matched } = await dispatchGenericWebhook({
      workspaceId: endpoint.workspaceId,
      actorUserId: endpoint.createdBy,
      payload: generic,
    });
    return { response: Response.json({ ok: true, matched }), outcome: "processed" };
  }

  const event = provider === "generic" ? normalizeGenericDeployment(payload) : normalizeEvent(provider, payload, eventName);
  if (!event) {
    return { response: Response.json({ ok: true, ignored: true }), outcome: "ignored" };
  }

  const stored = await storeEvent({ workspaceId: endpoint.workspaceId, actorUserId: endpoint.createdBy, event });
  const { linked, skipped } = stored;
  if (skipped > 0) {
    logger.info({ workspaceId: endpoint.workspaceId, provider, skipped }, "dev-link ticket keys did not resolve in this workspace");
  }
  // G6: fire PR automation triggers off the normalized stream; delivery
  // success never depends on rule outcomes.
  await dispatchDevLinkTriggers({
    workspaceId: endpoint.workspaceId,
    actorUserId: endpoint.createdBy,
    event: stored.event,
    reviewChanges: stored.reviewChanges,
  });
  // Two-way sync: one ticket-link comment per mapped PR/MR, best-effort so a
  // provider outage never fails (and retries) an otherwise processed delivery.
  await commentOnLinkedPullRequests({ workspaceId: endpoint.workspaceId, provider, event: stored.event }).catch((error) =>
    logger.error({ err: error, workspaceId: endpoint.workspaceId }, "pull request link comment failed"),
  );
  return {
    response: Response.json({ ok: true, action: event.action, linked, skipped }),
    outcome: stored.unknownKeys.length > 0 ? "no_ticket" : "processed",
    note: stored.unknownKeys.join(", ") || undefined,
  };
}

/**
 * Inbound integrations receiver (G2): the workspace is proven by the
 * signature, not the URL — verification tries each enabled endpoint secret
 * of the provider against the raw body. Verified deliveries dedupe on the
 * provider delivery id, normalize, and upsert dev links (G1); unknown ticket
 * keys are counted, never fatal (providers retry on non-2xx).
 *
 * A receipt is only kept for deliveries that were actually handled: a
 * rate-limited request never records one, and a crash or failed save releases
 * it, so the provider's retry is processed instead of swallowed as a duplicate.
 * Verified deliveries are listed in the settings screen with their outcome.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const { provider } = await params;
  if (!isIntegrationProvider(provider)) {
    return Response.json({ error: "Unknown provider" }, { status: 404 });
  }
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  // Rate-limit by IP before any secret is decrypted: verification costs one
  // AES decrypt + HMAC per enabled endpoint, so unauthenticated floods must
  // be throttled before that work (the per-endpoint limit below still
  // applies to matched generic deliveries).
  try {
    await checkIpRateLimit(`webhook-ip:${provider}`, clientIp(request), 300, 60_000);
  } catch (error) {
    if (error instanceof RateLimitError) return Response.json({ error: "Rate limited" }, { status: 429 });
    throw error;
  }

  const candidates = await enabledEndpointsForProvider(provider);
  const matches = candidates.filter((candidate) => {
    try {
      return signatureMatches(provider, decryptedEndpointSecret(candidate), request.headers, rawBody);
    } catch {
      return false;
    }
  });
  // Zero matches: bad signature. More than one: endpoints sharing a secret
  // make the tenant ambiguous — refuse rather than deliver to whichever
  // workspace happens to sort first.
  if (matches.length !== 1) {
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  }
  const endpoint = matches[0] as Endpoint;
  const eventName = request.headers.get(`x-${provider === "generic" ? "agile" : provider}-event`);
  const log = (outcome: DeliveryOutcome, note?: string) => recordDelivery({ endpointId: endpoint.id, event: eventName, outcome, note });

  const payload = parsePayload(request.headers.get("content-type"), rawBody);
  if (payload === undefined) {
    await log("invalid_payload");
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (provider === "generic") {
    try {
      await checkRateLimit(`webhook:${endpoint.id}`, 300, 60_000);
    } catch (error) {
      if (error instanceof RateLimitError) {
        await log("rate_limited");
        return Response.json({ error: "Rate limited" }, { status: 429 });
      }
      throw error;
    }
  }

  const deliveryId = deliveryIdFor(provider, request.headers, payload);
  // Rejected before a receipt is kept, so the corrected request is not treated as a duplicate.
  if (provider === "generic" && isGenericDeployment(payload)) {
    const problem = !normalizeGenericDeployment(payload)
      ? "A deployment needs environment, status and a full commit sha"
      : !deliveryId
        ? "A deployment needs a delivery ID (x-agile-delivery-id)"
        : null;
    if (problem) {
      await log("invalid_payload");
      return Response.json({ error: problem }, { status: 400 });
    }
  }
  let receiptId: string | null = null;
  if (deliveryId) {
    const [receipt] = await db
      .insert(webhookReceipts)
      .values({ endpointId: endpoint.id, externalId: deliveryId })
      .onConflictDoNothing()
      .returning({ id: webhookReceipts.id });
    if (!receipt) {
      await log("duplicate");
      return Response.json({ ok: true, deduplicated: true });
    }
    receiptId = receipt.id;
  }

  try {
    await touchIntegrationEndpoint(endpoint.id);
    const handled = await processDelivery(provider, endpoint, payload, eventName);
    await log(handled.outcome, handled.note);
    return handled.response;
  } catch (error) {
    logger.error({ err: error, provider, endpointId: endpoint.id }, "integration delivery failed");
    await log("failed");
    if (receiptId) {
      await db
        .delete(webhookReceipts)
        .where(eq(webhookReceipts.id, receiptId))
        .catch((releaseError) => logger.error({ err: releaseError, receiptId }, "could not release webhook receipt"));
    }
    throw error;
  }
}
