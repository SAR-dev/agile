/**
 * VEGA dataset seeder: loads the `dataset/` CSV/Markdown files into the dev
 * database — workspace `kikuya`, project `VEGA` with 20 tickets, project
 * roles, sprints, labels, and the linked wiki space `VEGA` with its pages.
 *
 * Idempotent: every row is upserted by its natural key (email, slug, key,
 * name), so the script can be re-run. Users are plain `users` rows like the
 * base seed (this app has no passwords; sign in with the email code flow).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, isNull, sql } from "drizzle-orm";
import { Marked } from "marked";
import { decodeEntities } from "../lib/import/convert/html";
import { htmlToTiptap, type TipTapDoc } from "../lib/import/convert/html-to-tiptap";
import { parseCsv, toRecords } from "../lib/import/csv";
import { logger } from "../lib/logger";
import { rankBetween } from "../lib/rank";
import { db, pool } from "./index";
import {
  labels,
  memberships,
  pages,
  pageVersions,
  projectMembers,
  projects,
  spaces,
  sprints,
  statuses,
  ticketLabels,
  tickets,
  ticketTypes,
  userSettings,
  users,
  workspaces,
} from "./schema";

const DATASET_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dataset");

function readTable(file: string): Record<string, string>[] {
  return toRecords(parseCsv(readFileSync(path.join(DATASET_DIR, file), "utf8")));
}

const marked = new Marked({ gfm: true });

/** Markdown (ticket/wiki descriptions) → TipTap JSON, via HTML. */
function markdownToJson(markdown: string): TipTapDoc {
  const html = marked.parse(markdown, { async: false });
  const result = htmlToTiptap(html);
  if (result.warnings.length > 0) logger.warn({ warnings: result.warnings }, "seed-vega: content dropped during conversion");
  return result.json;
}

/** Plain-text form for the `description_text` / `content_text` columns. */
function markdownToText(markdown: string): string {
  return decodeEntities(marked.parse(markdown, { async: false }).replace(/<[^>]+>/g, ""));
}

const PRIORITY: Record<string, "highest" | "high" | "medium" | "low" | "lowest"> = { high: "high", medium: "medium", low: "low" };
const STATUS: Record<string, string> = { "to do": "todo", "in progress": "in_progress", done: "done" };
const TYPE: Record<string, string> = { task: "task", story: "story" };

async function main(): Promise<void> {
  const workspaceRow = readTable("workspace.csv")[0];
  if (!workspaceRow) throw new Error("workspace.csv is empty");
  const usersRows = readTable("users.csv");
  const projectRow = readTable("project.csv")[0];
  const membersRows = readTable("project-members.csv");
  const sprintsRows = readTable("sprints.csv");
  const labelsRows = readTable("labels.csv");
  const ticketsRows = readTable("tickets.csv");
  const spaceRow = readTable("space.csv")[0];
  const wikiRows = readTable("wiki.csv");
  if (!projectRow || !spaceRow) throw new Error("project.csv or space.csv is empty");

  // --- users -----------------------------------------------------------
  const userIdByName = new Map<string, string>();
  for (const row of usersRows) {
    const email = row["email"].trim();
    const name = row["name"].trim();
    if (!email || !name) throw new Error(`users.csv row missing name/email: ${JSON.stringify(row)}`);
    await db.insert(users).values({ email, name }).onConflictDoNothing();
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) throw new Error(`user not found after insert: ${email}`);
    await db.insert(userSettings).values({ userId: user.id }).onConflictDoNothing();
    userIdByName.set(name, user.id);
  }
  const ownerId = userIdByName.get(usersRows.find((row) => row["role"] === "owner")?.["name"] ?? "");
  if (!ownerId) throw new Error("users.csv has no owner");

  // --- workspace + memberships -----------------------------------------
  await db
    .insert(workspaces)
    .values({ slug: workspaceRow["slug"].trim(), name: workspaceRow["name"].trim(), createdBy: ownerId })
    .onConflictDoNothing();
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, workspaceRow["slug"].trim())).limit(1);
  if (!workspace) throw new Error("workspace not found after insert");
  for (const row of usersRows) {
    const userId = userIdByName.get(row["name"].trim());
    if (!userId) throw new Error(`users.csv name not resolved: ${row["name"]}`);
    await db
      .insert(memberships)
      .values({ workspaceId: workspace.id, userId, role: row["role"] === "owner" ? "owner" : "member" })
      .onConflictDoNothing();
  }

  // --- statuses + ticket types (workspace-scoped) ------------------------
  for (const status of [
    { key: "todo", name: "To do", category: "todo" as const, color: "todo", rank: "a0" },
    { key: "in_progress", name: "In progress", category: "doing" as const, color: "progress", rank: "a1" },
    { key: "done", name: "Done", category: "done" as const, color: "done", rank: "a2" },
  ]) {
    await db
      .insert(statuses)
      .values({ workspaceId: workspace.id, ...status })
      .onConflictDoUpdate({ target: [statuses.workspaceId, statuses.key], set: { name: status.name } });
  }
  const statusIdByKey = new Map(
    (await db.select({ key: statuses.key, id: statuses.id }).from(statuses).where(eq(statuses.workspaceId, workspace.id))).map((row) => [
      row.key,
      row.id,
    ]),
  );
  for (const type of [
    { key: "epic", name: "Epic", color: "epic", parentRule: "none" as const, rank: "a0" },
    { key: "story", name: "Story", color: "story", parentRule: "epic_child" as const, rank: "a1" },
    { key: "task", name: "Task", color: "task", parentRule: "epic_child" as const, rank: "a2" },
    { key: "bug", name: "Bug", color: "bug", parentRule: "epic_child" as const, rank: "a3" },
    { key: "subtask", name: "Subtask", color: "task", parentRule: "subtask" as const, rank: "a4" },
  ]) {
    await db
      .insert(ticketTypes)
      .values({ workspaceId: workspace.id, ...type })
      .onConflictDoUpdate({ target: [ticketTypes.workspaceId, ticketTypes.key], set: { name: type.name } });
  }
  const typeIdByKey = new Map(
    (await db.select({ key: ticketTypes.key, id: ticketTypes.id }).from(ticketTypes).where(eq(ticketTypes.workspaceId, workspace.id))).map(
      (row) => [row.key, row.id],
    ),
  );

  // --- project -----------------------------------------------------------
  await db
    .insert(projects)
    .values({
      workspaceId: workspace.id,
      key: projectRow["key"].trim(),
      name: projectRow["name"].trim(),
      description: projectRow["description"] || null,
      leadId: ownerId,
      nextTicketNumber: 1,
    })
    .onConflictDoNothing();
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspace.id), eq(projects.key, projectRow["key"].trim())))
    .limit(1);
  if (!project) throw new Error("project not found after insert");

  // --- project roles -------------------------------------------------------
  for (const row of membersRows) {
    if (row["project key"].trim() !== projectRow["key"].trim())
      throw new Error(`project-members.csv has unexpected project: ${row["project key"]}`);
    const userId = userIdByName.get(row["name"].trim());
    if (!userId) throw new Error(`project-members.csv name not resolved: ${row["name"]}`);
    const role = row["role"].trim();
    if (role !== "lead" && role !== "member" && role !== "viewer") throw new Error(`project-members.csv has bad role: ${role}`);
    await db
      .insert(projectMembers)
      .values({ projectId: project.id, userId, role })
      .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role } });
  }

  // --- labels ---------------------------------------------------------------
  const labelIdByName = new Map<string, string>();
  for (const row of labelsRows) {
    const name = row["name"].trim();
    const color = row["color"].trim();
    await db
      .insert(labels)
      .values({ projectId: project.id, name, color })
      .onConflictDoUpdate({ target: [labels.projectId, labels.name], set: { color } });
    const [label] = await db
      .select({ id: labels.id })
      .from(labels)
      .where(and(eq(labels.projectId, project.id), eq(labels.name, name)))
      .limit(1);
    if (!label) throw new Error(`label not found after upsert: ${name}`);
    labelIdByName.set(name, label.id);
  }

  // --- sprints (no unique name constraint: select, then update or insert) ----
  const sprintIdByName = new Map<string, string>();
  for (const row of sprintsRows) {
    const name = row["name"].trim();
    const rawState = row["state"].trim();
    if (rawState !== "planned" && rawState !== "active" && rawState !== "completed")
      throw new Error(`sprints.csv has bad state: ${rawState}`);
    const state = rawState as "planned" | "active" | "completed";
    const startDate = row["start date"].trim() || null;
    const endDate = row["end date"].trim() || null;
    const fields = {
      projectId: project.id,
      name,
      goal: row["goal"] || null,
      state,
      startDate,
      endDate,
      startedAt: state === "planned" ? null : startDate ? new Date(`${startDate}T00:00:00Z`) : null,
      completedAt: state === "completed" ? (endDate ? new Date(`${endDate}T00:00:00Z`) : null) : null,
    };
    const [existing] = await db
      .select({ id: sprints.id })
      .from(sprints)
      .where(and(eq(sprints.projectId, project.id), eq(sprints.name, name)))
      .limit(1);
    if (existing) {
      await db.update(sprints).set(fields).where(eq(sprints.id, existing.id));
      sprintIdByName.set(name, existing.id);
    } else {
      const [created] = await db.insert(sprints).values(fields).returning({ id: sprints.id });
      if (!created) throw new Error("sprint insert returned no row");
      sprintIdByName.set(name, created.id);
    }
  }

  // --- tickets -------------------------------------------------------------
  let rank: string | null = null;
  let maxNumber = 0;
  for (const row of ticketsRows) {
    const number = Number(row["ticket key"].split("-")[1]);
    if (!Number.isInteger(number)) throw new Error(`tickets.csv has bad ticket key: ${row["ticket key"]}`);
    maxNumber = Math.max(maxNumber, number);
    const statusKey = STATUS[row["status"].trim().toLowerCase()];
    const typeKey = TYPE[row["ticket type"].trim().toLowerCase()];
    const priority = PRIORITY[row["priority"].trim().toLowerCase()];
    if (!statusKey || !typeKey || !priority) {
      throw new Error(`tickets.csv row ${row["ticket key"]} has unknown status/type/priority`);
    }
    const assigneeId = userIdByName.get(row["assignee"].trim());
    const reporterId = userIdByName.get(row["reporter"].trim());
    if (!assigneeId || !reporterId) throw new Error(`tickets.csv row ${row["ticket key"]} has unknown assignee/reporter`);
    const sprintName = row["sprint"].trim();
    const sprintId = sprintName ? (sprintIdByName.get(sprintName) ?? null) : null;
    if (sprintName && !sprintId) throw new Error(`tickets.csv references unknown sprint: ${sprintName}`);
    const labelIds = row["labels"]
      .split(";")
      .map((value) => value.trim())
      .filter((value) => value !== "")
      .map((value) => {
        const id = labelIdByName.get(value);
        if (!id) throw new Error(`tickets.csv references unknown label: ${value}`);
        return id;
      });
    const description = row["description"].trim();
    rank = rankBetween(rank, null);
    const typeId = typeIdByKey.get(typeKey);
    const statusId = statusIdByKey.get(statusKey);
    if (!typeId || !statusId) throw new Error(`missing status/type for ${row["ticket key"]}`);

    const values = {
      projectId: project.id,
      number,
      title: row["summary"].trim(),
      typeId,
      statusId,
      priority,
      reporterId,
      assigneeId,
      sprintId,
      estimate: row["story points"].trim() ? `${row["story points"].trim()}.0` : null,
      rank: rank ?? "a0",
      createdAt: new Date(row["created"]),
      updatedAt: new Date(row["updated"]),
      descriptionJson: description ? markdownToJson(description) : null,
      descriptionText: description ? markdownToText(description) : null,
    };
    const [existing] = await db
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.projectId, project.id), eq(tickets.number, number)))
      .limit(1);
    const ticketId = existing
      ? (await db.update(tickets).set(values).where(eq(tickets.id, existing.id)).returning({ id: tickets.id }))[0]?.id
      : (await db.insert(tickets).values(values).returning({ id: tickets.id }))[0]?.id;
    if (!ticketId) throw new Error(`ticket ${row["ticket key"]} insert/update returned no row`);
    await db.delete(ticketLabels).where(eq(ticketLabels.ticketId, ticketId));
    if (labelIds.length > 0) await db.insert(ticketLabels).values(labelIds.map((labelId) => ({ ticketId, labelId })));
  }
  await db
    .update(projects)
    .set({ nextTicketNumber: maxNumber + 1 })
    .where(eq(projects.id, project.id));

  // --- wiki space (linked to the project) -----------------------------------
  const spaceKey = spaceRow["key"].trim();
  const spaceProjectKey = spaceRow["project"]?.trim();
  const spaceProjectId = spaceProjectKey && spaceProjectKey === projectRow["key"].trim() ? project.id : null;
  await db
    .insert(spaces)
    .values({
      workspaceId: workspace.id,
      key: spaceKey,
      name: spaceRow["name"].trim(),
      description: spaceRow["description"] || null,
      projectId: spaceProjectId,
      createdBy: ownerId,
    })
    .onConflictDoUpdate({
      target: [spaces.workspaceId, spaces.key],
      set: { name: spaceRow["name"].trim(), description: spaceRow["description"] || null, projectId: spaceProjectId },
    });
  const [space] = await db
    .select()
    .from(spaces)
    .where(and(eq(spaces.workspaceId, workspace.id), eq(spaces.key, spaceKey)))
    .limit(1);
  if (!space) throw new Error("space not found after upsert");

  // --- wiki pages -------------------------------------------------------------
  let pageRank: string | null = null;
  for (const row of wikiRows) {
    const title = row["title"].trim();
    const body = row["description"] ?? "";
    const contentJson = markdownToJson(body);
    const contentText = markdownToText(body);
    pageRank = rankBetween(pageRank, null);
    const [existing] = await db
      .select({ id: pages.id, currentVersionId: pages.currentVersionId })
      .from(pages)
      .where(and(eq(pages.spaceId, space.id), eq(pages.title, title), isNull(pages.deletedAt)))
      .limit(1);
    if (existing) {
      const [versionRow] = await db
        .select({ next: sql<number>`coalesce(max(${pageVersions.versionNumber}), 0) + 1` })
        .from(pageVersions)
        .where(eq(pageVersions.pageId, existing.id))
        .limit(1);
      const versionNumber = versionRow?.next ?? 1;
      const [version] = await db
        .insert(pageVersions)
        .values({ pageId: existing.id, versionNumber, title, contentJson, authorId: ownerId })
        .returning({ id: pageVersions.id });
      if (!version) throw new Error("page version insert returned no row");
      await db.update(pages).set({ contentText, currentVersionId: version.id, updatedAt: new Date() }).where(eq(pages.id, existing.id));
    } else {
      const [page] = await db
        .insert(pages)
        .values({ spaceId: space.id, title, rank: pageRank ?? "a0", contentText, createdBy: ownerId })
        .returning({ id: pages.id });
      if (!page) throw new Error("page insert returned no row");
      const [version] = await db
        .insert(pageVersions)
        .values({ pageId: page.id, versionNumber: 1, title, contentJson, authorId: ownerId })
        .returning({ id: pageVersions.id });
      if (!version) throw new Error("page version insert returned no row");
      await db.update(pages).set({ currentVersionId: version.id }).where(eq(pages.id, page.id));
    }
  }

  logger.info(
    {
      workspace: workspace.slug,
      project: project.key,
      users: usersRows.length,
      tickets: ticketsRows.length,
      sprints: sprintsRows.length,
      labels: labelsRows.length,
      pages: wikiRows.length,
    },
    "VEGA seed complete",
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .catch((error: unknown) => {
      logger.error({ err: error }, "VEGA seed failed");
      process.exitCode = 1;
    })
    .finally(() => {
      void pool.end();
    });
}
