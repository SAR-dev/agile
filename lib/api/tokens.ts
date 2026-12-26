import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { apiTokens } from "@/db/schema/api";
import { logAdminAction } from "@/lib/admin/audit";
import { sha256Hex } from "@/lib/auth/crypto";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type ApiScope, assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";

export type ApiTokenView = {
  id: string;
  name: string;
  /** Display prefix of the token (first characters only; never authenticates). */
  prefix: string;
  scopes: ApiScope[];
  createdBy: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  /** 90 days from creation for newly minted tokens; null for legacy rows. */
  expiresAt: string | null;
  createdAt: string;
};

type TokenRow = typeof apiTokens.$inferSelect;

function toView(row: TokenRow): ApiTokenView {
  return {
    id: row.id,
    name: row.name,
    prefix: row.tokenPrefix,
    scopes: row.scopes as ApiScope[],
    createdBy: row.createdBy,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

const TOKEN_BYTES = 32;

function mintToken(): { plain: string; hash: string; prefix: string } {
  const plain = `agt_${randomBytes(TOKEN_BYTES).toString("base64url")}`;
  return { plain, hash: sha256Hex(plain), prefix: plain.slice(0, 12) };
}

export function normalizeScopes(scopes: ApiScope[]): ApiScope[] {
  const cleaned = [...new Set(scopes)].filter((scope) => scope === "read" || scope === "write");
  if (cleaned.length === 0) throw new ValidationError("A token needs at least one scope", { scopes: "required" });
  return cleaned;
}

/**
 * Token administration is session-only: a (possibly leaked) write-scoped
 * API token must never mint replacement tokens or revoke legitimate ones,
 * or incident-response revocation would leave the attacker's token alive.
 */
function assertSessionTokenManagement(ctx: Ctx): void {
  if (ctx.apiTokenId) throw new ForbiddenError("API tokens can only be managed from the app settings");
}

/** Creates a token; the plaintext is returned once and never stored. */
export async function createToken(
  ctx: Ctx,
  workspaceId: string,
  input: { name: string; scopes: ApiScope[] },
): Promise<{ token: ApiTokenView; plainToken: string }> {
  assertSessionTokenManagement(ctx);
  assertCan(ctx, "workspace:manage", { workspaceId });
  const { plain, hash, prefix } = mintToken();
  const [row] = await db
    .insert(apiTokens)
    .values({
      workspaceId,
      name: input.name,
      tokenHash: hash,
      tokenPrefix: prefix,
      scopes: normalizeScopes(input.scopes),
      createdBy: ctx.userId,
      expiresAt: new Date(now().getTime() + 90 * 86_400_000),
    })
    .returning();
  if (!row) throw new ValidationError("Token could not be created");
  await logAdminAction(ctx, "api_token_created", "api_token", row.id, { workspaceId, scopes: row.scopes });
  return { token: toView(row), plainToken: plain };
}

export async function listTokens(ctx: Ctx, workspaceId: string): Promise<ApiTokenView[]> {
  assertSessionTokenManagement(ctx);
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db.select().from(apiTokens).where(eq(apiTokens.workspaceId, workspaceId)).orderBy(asc(apiTokens.createdAt));
  return rows.map(toView);
}

/** Revokes a token immediately (later requests fail auth) and audits the revoke. */
export async function revokeToken(ctx: Ctx, workspaceId: string, tokenId: string): Promise<ApiTokenView> {
  assertSessionTokenManagement(ctx);
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [row] = await db
    .select()
    .from(apiTokens)
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Token not found");
  if (row.revokedAt) return toView(row);
  const [updated] = await db.update(apiTokens).set({ revokedAt: new Date() }).where(eq(apiTokens.id, row.id)).returning();
  if (!updated) throw new NotFoundError("Token not found");
  await logAdminAction(ctx, "api_token_revoked", "api_token", row.id, { workspaceId });
  return toView(updated);
}

export type VerifiedToken = { row: TokenRow };

/** Looks a bearer token up by hash; revoked or unknown tokens verify to null. */
export async function verifyToken(plain: string): Promise<VerifiedToken | null> {
  const hash = sha256Hex(plain);
  const [row] = await db
    .select()
    .from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, hash), isNull(apiTokens.revokedAt), or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, now()))))
    .limit(1);
  if (!row) return null;
  // Touch last-used at most once a minute so hot paths stay read-only.
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id));
  }
  return { row };
}
