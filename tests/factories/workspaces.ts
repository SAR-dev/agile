import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { now } from "@/lib/time";

function randomEmail(prefix: string): string {
  return `${prefix}-${randomBytes(4).toString("hex")}@example.test`;
}

function randomSlug(): string {
  return `ws-${randomBytes(5).toString("hex")}`;
}

function randomKey(): string {
  return `P${randomBytes(3).toString("hex").toUpperCase()}`;
}

/** Local copy; replace with tests/factories/identity.ts when the auth agent adds it. */
export async function createUser(input: { email?: string; name?: string } = {}) {
  const [user] = await db
    .insert(users)
    .values({ email: input.email ?? randomEmail("user"), name: input.name ?? "Test User" })
    .returning();
  if (!user) throw new Error("Could not create test user");
  return user;
}

export async function createWorkspace(input: { ownerId: string; name?: string; slug?: string }) {
  const [workspace] = await db
    .insert(workspaces)
    .values({
      slug: input.slug ?? randomSlug(),
      name: input.name ?? "Test Workspace",
      createdBy: input.ownerId,
    })
    .returning();
  if (!workspace) throw new Error("Could not create test workspace");
  await db.insert(memberships).values({
    workspaceId: workspace.id,
    userId: input.ownerId,
    role: "owner",
    joinedAt: now(),
  });
  return workspace;
}

export async function createProject(input: { workspaceId: string; key?: string; name?: string; leadId?: string | null }) {
  const [project] = await db
    .insert(projects)
    .values({
      workspaceId: input.workspaceId,
      key: input.key ?? randomKey(),
      name: input.name ?? "Test Project",
      leadId: input.leadId ?? null,
    })
    .returning();
  if (!project) throw new Error("Could not create test project");
  return project;
}

export async function createMembership(input: { workspaceId: string; userId: string; role: "owner" | "member" }) {
  const [membership] = await db
    .insert(memberships)
    .values({
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: input.role,
      joinedAt: now(),
    })
    .returning();
  if (!membership) throw new Error("Could not create test membership");
  return membership;
}

export async function createInvite(input: { workspaceId: string; invitedBy: string; email?: string; role?: "owner" | "member" }) {
  const tokenHash = createHash("sha256").update(randomUUID()).digest("hex");
  const [invite] = await db
    .insert(invites)
    .values({
      workspaceId: input.workspaceId,
      email: input.email ?? randomEmail("invite"),
      role: input.role ?? "member",
      tokenHash,
      invitedBy: input.invitedBy,
      expiresAt: new Date(now().getTime() + 7 * 24 * 60 * 60 * 1000),
    })
    .returning();
  if (!invite) throw new Error("Could not create test invite");
  return invite;
}

/** Turns on the restricted-access switch without going through the service. */
export async function restrictProject(projectId: string): Promise<void> {
  await db.update(projects).set({ restricted: true }).where(eq(projects.id, projectId));
}
