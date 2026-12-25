import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookReceipts } from "@/db/schema/api";
import { clientIp } from "@/lib/auth/http";
import { checkIpRateLimit, checkRateLimit } from "@/lib/auth/rate-limit";
import { upsertDevLink } from "@/lib/devlinks/service";
import { RateLimitError } from "@/lib/errors";
import { dispatchDevLinkTriggers } from "@/lib/integrations/dispatch";
import { decryptedEndpointSecret, enabledEndpointsForProvider, touchIntegrationEndpoint } from "@/lib/integrations/endpoints";
import { dispatchGenericWebhook, parseGenericPayload } from "@/lib/integrations/generic";
import { normalizeEvent } from "@/lib/integrations/normalize";
import { type IntegrationProvider, isIntegrationProvider } from "@/lib/integrations/providers";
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

async function processDelivery(provider: IntegrationProvider, endpoint: Endpoint, payload: unknown): Promise<Response> {
  if (provider === "generic") {
    const generic = parseGenericPayload(payload);
    if (!generic) return Response.json({ ok: true, ignored: true });
    const { matched } = await dispatchGenericWebhook({
      workspaceId: endpoint.workspaceId,
      actorUserId: endpoint.createdBy,
      payload: generic,
    });
    return Response.json({ ok: true, matched });
  }

  const event = normalizeEvent(provider, payload);
  if (!event) {
    return Response.json({ ok: true, ignored: true });
  }

  let linked = 0;
  let skipped = 0;
  for (const link of event.devLinks) {
    const result = await upsertDevLink({
      workspaceId: endpoint.workspaceId,
      provider,
      actorId: endpoint.createdBy,
      ...link,
    }).catch((error) => {
      logger.error({ err: error, provider, externalId: link.externalId }, "dev-link upsert failed");
      return null;
    });
    if (result) linked += 1;
    else skipped += 1;
  }
  if (skipped > 0) {
    logger.info({ workspaceId: endpoint.workspaceId, provider, skipped }, "dev-link ticket keys did not resolve in this workspace");
  }
  // G6: fire PR automation triggers off the normalized stream; delivery
  // success never depends on rule outcomes.
  await dispatchDevLinkTriggers({ workspaceId: endpoint.workspaceId, actorUserId: endpoint.createdBy, event });
  return Response.json({ ok: true, action: event.action, linked, skipped });
}

/**
 * Inbound integrations receiver (G2): the workspace is proven by the
 * signature, not the URL — verification tries each enabled endpoint secret
 * of the provider against the raw body. Verified deliveries dedupe on the
 * provider delivery id, normalize, and upsert dev links (G1); unknown ticket
 * keys are counted, never fatal (providers retry on non-2xx).
 *
 * A receipt is only kept for deliveries that were actually handled: a
 * rate-limited request never records one, and an unexpected crash releases
 * it, so the provider's retry is processed instead of swallowed as a duplicate.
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

  const payload = parsePayload(request.headers.get("content-type"), rawBody);
  if (payload === undefined) {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (provider === "generic") {
    try {
      await checkRateLimit(`webhook:${endpoint.id}`, 300, 60_000);
    } catch (error) {
      if (error instanceof RateLimitError) return Response.json({ error: "Rate limited" }, { status: 429 });
      throw error;
    }
  }

  const deliveryId = deliveryIdFor(provider, request.headers, payload);
  let receiptId: string | null = null;
  if (deliveryId) {
    const [receipt] = await db
      .insert(webhookReceipts)
      .values({ endpointId: endpoint.id, externalId: deliveryId })
      .onConflictDoNothing()
      .returning({ id: webhookReceipts.id });
    if (!receipt) {
      return Response.json({ ok: true, deduplicated: true });
    }
    receiptId = receipt.id;
  }

  try {
    await touchIntegrationEndpoint(endpoint.id);
    return await processDelivery(provider, endpoint, payload);
  } catch (error) {
    if (receiptId) {
      await db
        .delete(webhookReceipts)
        .where(eq(webhookReceipts.id, receiptId))
        .catch((releaseError) => logger.error({ err: releaseError, receiptId }, "could not release webhook receipt"));
    }
    throw error;
  }
}
