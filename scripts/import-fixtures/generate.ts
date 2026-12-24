/**
 * Deterministic demo-data generator for the Jira/Confluence importer.
 *
 * Everything is derived from one seeded model so the source-native outputs
 * (Jira REST/CSV, Confluence REST/storage) cannot disagree, and regenerating
 * with the same seed reproduces the committed golden bytes.
 *
 *   pnpm import:fixtures --size small --seed 42
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml } from "../../lib/import/convert/html";
import { storageToHtml } from "../../lib/import/convert/storage";

export type Size = "small" | "medium" | "large";

const SIZES: Record<Size, { jiraTickets: number; confluencePages: number }> = {
  small: { jiraTickets: 25, confluencePages: 8 },
  medium: { jiraTickets: 300, confluencePages: 80 },
  large: { jiraTickets: 2500, confluencePages: 400 },
};

const BASE_TIME = Date.parse("2026-12-01T09:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

/** Seeded PRNG (mulberry32); the only source of variation in the dataset. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (offsetDays: number, hours = 0) => new Date(BASE_TIME + offsetDays * DAY + hours * 3600_000).toISOString();

type AdfNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: AdfNode[];
};
type AdfDoc = { version: 1; type: "doc"; content: AdfNode[] };

const text = (value: string, marks?: AdfNode["marks"]): AdfNode => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
const paragraph = (...content: AdfNode[]): AdfNode => ({ type: "paragraph", content });
const doc = (...content: AdfNode[]): AdfDoc => ({ version: 1, type: "doc", content });

export type JiraUser = { accountId: string; displayName: string; emailAddress?: string };
export type ConfluenceUser = { accountId: string; displayName: string; emailAddress?: string };

const JIRA_USERS = {
  admin: { accountId: "acc-admin", displayName: "Demo Admin", emailAddress: "admin@example.test" },
  dev: { accountId: "acc-dev", displayName: "Demo Dev", emailAddress: "dev@example.test" },
  gone: { accountId: "acc-gone", displayName: "Former Colleague" }, // no visible email (trap)
} satisfies Record<string, JiraUser>;

const CONFLUENCE_USERS = {
  admin: { accountId: "acc-admin", displayName: "Demo Admin", emailAddress: "admin@example.test" },
  writer: { accountId: "acc-writer", displayName: "Docs Writer", emailAddress: "writer@example.test" },
} satisfies Record<string, ConfluenceUser>;

export type JiraTicket = {
  id: string;
  key: string;
  fields: {
    summary: string;
    tickettype: { name: string };
    status: { name: string; statusCategory: { key: "new" | "indeterminate" | "done" } };
    priority: { name: string };
    assignee: JiraUser | null;
    reporter: JiraUser;
    created: string;
    updated: string;
    labels: string[];
    description: AdfDoc;
    parent?: { key: string };
    customfield_10016?: number | null;
    duedate?: string | null;
    ticketlinks?: {
      id: string;
      type: { name: string; inward: string; outward: string };
      inwardTicket?: { key: string };
      outwardTicket?: { key: string };
    }[];
    attachment?: { id: string; filename: string; mimeType: string; size: number; author: JiraUser; created: string }[];
    comment?: { comments: { id: string; author: JiraUser; body: AdfDoc; created: string }[] };
  };
};

export type ConfluencePage = {
  id: string;
  title: string;
  spaceKey: string;
  parentId: string | null;
  bodyStorage: string;
  versions: { number: number; message: string | null; by: ConfluenceUser; when: string; body: string }[];
  comments: { id: string; author: ConfluenceUser; body: string; created: string; parentId: string | null }[];
  attachments: { id: string; filename: string; mediaType: string; size: number; version: number }[];
};

export type FixtureModel = {
  seed: number;
  size: Size;
  jira: {
    project: { id: string; key: string; name: string; description: string };
    tickets: JiraTicket[];
    sprints: { id: number; name: string; state: string; startDate?: string; endDate?: string; goal?: string }[];
  };
  confluence: { space: { id: string; key: string; name: string; description: string }; pages: ConfluencePage[] };
};

const DESCRIPTIONS: AdfDoc[] = [
  doc(
    { type: "heading", attrs: { level: 2 }, content: [text("Context")] },
    paragraph(
      text("The import must keep "),
      text("formatting", [{ type: "strong" }]),
      text(" and "),
      text("links", [{ type: "link", attrs: { href: "https://example.test/docs" } }]),
      text("."),
    ),
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [paragraph(text("first point"))] },
        { type: "listItem", content: [paragraph(text("second point"))] },
      ],
    },
  ),
  doc(
    paragraph(text("Run the query below.")),
    { type: "codeBlock", attrs: { language: "sql" }, content: [text("select 1 from tickets;")] },
    { type: "panel", attrs: { panelType: "warning" }, content: [paragraph(text("This panel becomes a blockquote."))] },
  ),
  doc(
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [paragraph(text("Field"))] },
            { type: "tableHeader", content: [paragraph(text("Value"))] },
          ],
        },
        {
          type: "tableRow",
          content: [
            { type: "tableCell", content: [paragraph(text("owner"))] },
            { type: "tableCell", content: [paragraph(text("team-a"))] },
          ],
        },
      ],
    },
    paragraph(text("Thanks "), { type: "mention", attrs: { id: "acc-dev", text: "@Demo Dev" } }, text("!")),
  ),
  doc(
    {
      type: "mediaSingle",
      attrs: { layout: "center" },
      content: [{ type: "media", attrs: { type: "file", id: "att-1", collection: "content-1", alt: "diagram.png" } }],
    },
    paragraph(text("See "), { type: "inlineCard", attrs: { url: "https://example.test/ENG-1" } }),
  ),
  doc(
    {
      type: "taskList",
      content: [
        { type: "taskItem", attrs: { state: "TODO" }, content: [text("migrate me")] },
        { type: "taskItem", attrs: { state: "DONE" }, content: [text("already done")] },
      ],
    },
    { type: "blockquote", content: [paragraph(text("Quoted text with <script>alert(1)</script> inside."))] },
  ),
];

const STORAGE_BODIES = [
  `<p>Intro paragraph with <strong>bold</strong> and <em>italic</em>.</p><h2>Sub-heading</h2><ul><li>one</li><li>two</li></ul>`,
  `<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">sql</ac:parameter><ac:plain-text-body><![CDATA[select 1;]]></ac:plain-text-body></ac:structured-macro>`,
  `<ac:structured-macro ac:name="info"><ac:rich-text-body><p>An info panel.</p></ac:rich-text-body></ac:structured-macro>`,
  `<p>An image: <ac:image><ri:attachment ri:filename="diagram.png" /></ac:image></p><p>And a <ac:link><ri:page ri:content-title="Home" /><ac:plain-text-link-body><![CDATA[page link]]></ac:plain-text-link-body></ac:link>.</p>`,
  `<ac:task-list><ac:task><ac:task-status>incomplete</ac:task-status><ac:task-body>do it</ac:task-body></ac:task></ac:task-list>`,
  `<p>Hostile: <script>alert(1)</script><a href="javascript:alert(1)">click</a><img src=x onerror="alert(1)" /></p>`,
  `<table><tbody><tr><th>Field</th><th>Value</th></tr><tr><td>owner</td><td>team-a</td></tr></tbody></table>`,
  `<p>Unknown macro follows:</p><ac:structured-macro ac:name="widget" />`,
];

const TRAP_SUMMARY = `Trap: trap-ticket with an emoji 🚀, RTL שלום, CJK 漢字 and a very long title ${"x".repeat(240)}`;
const TRAP_BODY = `<p>Long page body: ${"lorem ipsum ".repeat(2000)}</p>`;

export function buildModel(size: Size, seed: number): FixtureModel {
  const random = rng(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const count = SIZES[size];
  const project = { id: "10000", key: "ENG", name: "Demo Corp Engineering", description: "Generated demo project" };

  const tickets: JiraTicket[] = [];
  const types = ["Epic", "Story", "Task", "Bug", "Task", "Task", "Sub-task"];
  const priorities = ["Highest", "High", "Medium", "Low", "Lowest"];
  const statuses = [
    { name: "To Do", statusCategory: { key: "new" as const } },
    { name: "In Progress", statusCategory: { key: "indeterminate" as const } },
    { name: "Done", statusCategory: { key: "done" as const } },
  ];
  for (let i = 1; i <= count.jiraTickets; i += 1) {
    const type = i === 1 ? "Epic" : types[i % types.length];
    const isSubtask = type === "Sub-task";
    // One sub-task deliberately has another sub-task as its parent (a trap).
    const parentIndex = i % 14 === 6 && i > 7 ? i - 7 : i - 2;
    const parentKey = isSubtask ? `ENG-${Math.max(1, parentIndex)}` : undefined;
    // Deliberate traps in the first few tickets.
    const priority = i === 2 ? "Blocker" : priorities[i % priorities.length];
    const summary = i === 3 ? TRAP_SUMMARY : `${type} ${i}: migrate demo data`;
    const assignee = i === 4 ? JIRA_USERS.gone : pick([JIRA_USERS.admin, JIRA_USERS.dev]);
    const created = iso(i - count.jiraTickets, i % 8);
    const comments =
      i % 3 === 0 ? [{ id: `c-${i}-1`, author: JIRA_USERS.dev, body: doc(paragraph(text(`Comment ${i}`))), created: iso(i - 10) }] : [];
    if (i % 5 === 0) {
      comments.push({ id: `c-${i}-2`, author: JIRA_USERS.admin, body: doc(paragraph(text(`Reply ${i}`))), created: iso(i - 9) });
      comments.push({ id: `c-${i}-3`, author: JIRA_USERS.dev, body: doc(paragraph(text(`Reply to reply ${i}`))), created: iso(i - 8) });
    }
    tickets.push({
      id: String(10000 + i),
      key: `ENG-${i}`,
      fields: {
        summary,
        tickettype: { name: type },
        status: statuses[i % statuses.length] as JiraTicket["fields"]["status"],
        priority: { name: priority },
        assignee: i % 7 === 0 ? null : assignee,
        reporter: JIRA_USERS.admin,
        created,
        updated: iso(i - count.jiraTickets + 1, 3),
        labels: i % 4 === 0 ? ["imported", "demo"] : ["demo"],
        description: pick(DESCRIPTIONS),
        ...(parentKey ? { parent: { key: parentKey } } : {}),
        customfield_10016: i % 6,
        duedate: i % 9 === 0 ? "2026-12-24" : null,
        ticketlinks:
          i === 5
            ? [
                { id: "l-1", type: { name: "Blocks", inward: "is blocked by", outward: "blocks" }, outwardTicket: { key: "ENG-1" } },
                { id: "l-2", type: { name: "Blocks", inward: "is blocked by", outward: "blocks" }, inwardTicket: { key: "ENG-1" } },
                { id: "l-3", type: { name: "Relates", inward: "relates to", outward: "relates to" }, outwardTicket: { key: "ENG-5" } },
                { id: "l-4", type: { name: "Blocks", inward: "is blocked by", outward: "blocks" }, outwardTicket: { key: "ENG-5" } },
              ]
            : i === 6
              ? [
                  {
                    id: "l-self",
                    type: { name: "Relates", inward: "relates to", outward: "relates to" },
                    outwardTicket: { key: `ENG-${i}` },
                  },
                ]
              : undefined,
        attachment:
          i % 4 === 0
            ? [
                { id: `a-${i}-1`, filename: "diagram.png", mimeType: "image/png", size: 68, author: JIRA_USERS.dev, created },
                { id: `a-${i}-2`, filename: "notes.txt", mimeType: "text/plain", size: 24, author: JIRA_USERS.dev, created },
                { id: `a-${i}-3`, filename: "diagram.png", mimeType: "image/png", size: 80, author: JIRA_USERS.admin, created },
              ]
            : undefined,
        ...(comments.length ? { comment: { comments } } : {}),
      },
    });
  }

  const pages: ConfluencePage[] = [];
  for (let i = 1; i <= count.confluencePages; i += 1) {
    const id = String(200 + i * 10);
    const parentId = i === 1 ? null : String(200 + Math.max(1, i - 2) * 10);
    // Force the traps: hostile HTML, an unknown macro and an over-limit body.
    const body =
      i === count.confluencePages
        ? TRAP_BODY
        : i === 5
          ? (STORAGE_BODIES[5] as string)
          : i === 6
            ? (STORAGE_BODIES[7] as string)
            : pick(STORAGE_BODIES);
    const versions = [
      { number: 1, message: "Initial", by: CONFLUENCE_USERS.writer, when: iso(-30 + i), body: `<p>First version of page ${i}.</p>` },
      { number: 2, message: "Update", by: CONFLUENCE_USERS.admin, when: iso(-20 + i), body },
    ];
    pages.push({
      id,
      title: i === 4 ? "Page with 🚀 emoji and 漢字" : i === 1 ? "Home" : `Demo page ${i}`,
      spaceKey: "DOCS",
      parentId,
      bodyStorage: body,
      versions,
      comments:
        i % 2 === 0
          ? [
              { id: `pc-${i}-1`, author: CONFLUENCE_USERS.writer, body: `<p>Page comment ${i}</p>`, created: iso(-10 + i), parentId: null },
              { id: `pc-${i}-2`, author: CONFLUENCE_USERS.admin, body: `<p>Reply ${i}</p>`, created: iso(-9 + i), parentId: `pc-${i}-1` },
              // Every fourth page has a reply to a reply (a trap).
              ...(i % 4 === 0
                ? [
                    {
                      id: `pc-${i}-3`,
                      author: CONFLUENCE_USERS.writer,
                      body: `<p>Reply to reply ${i}</p>`,
                      created: iso(-8 + i),
                      parentId: `pc-${i}-2`,
                    },
                  ]
                : []),
            ]
          : [],
      attachments: i % 3 === 0 ? [{ id: `pa-${i}`, filename: "diagram.png", mediaType: "image/png", size: 68, version: 1 }] : [],
    });
  }

  return {
    seed,
    size,
    jira: {
      project,
      tickets,
      sprints: [
        { id: 1, name: "Demo Sprint 1", state: "closed", startDate: iso(-20), endDate: iso(-6), goal: "Finish the demo import" },
        { id: 2, name: "Demo Sprint 2", state: "active", startDate: iso(-5), endDate: iso(9), goal: "Ship it" },
      ],
    },
    confluence: {
      space: { id: "300", key: "DOCS", name: "Demo Docs", description: "Generated demo space" },
      pages,
    },
  };
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Serialise the model into source-native files. Returns a path → content map. */
export function renderFixtures(model: FixtureModel): Record<string, string | Buffer> {
  const { jira, confluence } = model;
  const maxComments = Math.max(...jira.tickets.map((ticket) => ticket.fields.comment?.comments.length ?? 0), 0);
  const csvHeader = ["Ticket key", "Summary", "Ticket Type", "Status", "Priority", "Assignee", "Reporter", "Created", "Updated", "Labels"];
  for (let i = 0; i < maxComments; i += 1) csvHeader.push("Comment");
  const csvRows = jira.tickets.map((ticket) => {
    const cells = [
      ticket.key,
      ticket.fields.summary,
      ticket.fields.tickettype.name,
      ticket.fields.status.name,
      ticket.fields.priority.name,
      ticket.fields.assignee?.displayName ?? "",
      ticket.fields.reporter.displayName,
      ticket.fields.created,
      ticket.fields.updated,
      ticket.fields.labels.join(";"),
    ];
    for (let i = 0; i < maxComments; i += 1) {
      const comment = ticket.fields.comment?.comments[i];
      cells.push(
        comment ? comment.body.content.map((node) => node.content?.map((child) => child.text ?? "").join("") ?? "").join(" ") : "",
      );
    }
    return cells.map(csvCell).join(",");
  });

  const manifest = {
    generator: "scripts/import-fixtures",
    seed: model.seed,
    size: model.size,
    jira: {
      projects: 1,
      tickets: jira.tickets.length,
      comments: jira.tickets.reduce((sum, ticket) => sum + (ticket.fields.comment?.comments.length ?? 0), 0),
      attachments: jira.tickets.reduce((sum, ticket) => sum + (ticket.fields.attachment?.length ?? 0), 0),
      sprints: jira.sprints.length,
    },
    confluence: {
      spaces: 1,
      pages: confluence.pages.length,
      versions: confluence.pages.reduce((sum, page) => sum + page.versions.length, 0),
      comments: confluence.pages.reduce((sum, page) => sum + page.comments.length, 0),
      attachments: confluence.pages.reduce((sum, page) => sum + page.attachments.length, 0),
    },
    samples: {
      jiraTicket: { key: jira.tickets[0]?.key, summary: jira.tickets[0]?.fields.summary },
      confluencePage: { id: confluence.pages[0]?.id, title: confluence.pages[0]?.title },
    },
    traps: [
      "unknown priority 'Blocker'",
      "title over 255 characters",
      "ticket whose assignee has no visible email",
      "sub-task under a sub-task",
      "self link and the same link stored from both sides",
      "reply to a reply",
      "emoji, RTL and CJK text",
      "duplicate attachment filenames",
      "hostile HTML in a page body",
      "unknown Confluence macro (widget)",
      "page body over the description limits",
    ],
  };

  const htmlDir = "confluence/html";
  const htmlFiles: Record<string, string | Buffer> = {};
  const byParent = new Map<string | null, ConfluencePage[]>();
  for (const page of confluence.pages) {
    const list = byParent.get(page.parentId) ?? [];
    list.push(page);
    byParent.set(page.parentId, list);
  }
  const treeHtml = (parentId: string | null): string =>
    `<ul>${(byParent.get(parentId) ?? [])
      .map((page) => `<li><a href="pages/${page.id}.html">${escapeHtml(page.title)}</a>${treeHtml(page.id)}</li>`)
      .join("")}</ul>`;
  htmlFiles[`${htmlDir}/index.html`] =
    `<!doctype html><html><head><title>${escapeHtml(confluence.space.name)}</title></head><body><h1>${escapeHtml(confluence.space.name)}</h1>${treeHtml(null)}</body></html>\n`;
  const TINY_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  );
  for (const page of confluence.pages) {
    const { html } = storageToHtml(page.bodyStorage);
    const rendered = html.replace(
      /<img data-confluence-attachment="([^"]+)"[^>]*>/g,
      (_match, name: string) => `<img src="attachments/${page.id}/${name}" alt="${name}">`,
    );
    htmlFiles[`${htmlDir}/pages/${page.id}.html`] =
      `<!doctype html><html><head><title>${escapeHtml(page.title)}</title></head><body><div class="wiki-content">${rendered}</div></body></html>\n`;
    for (const attachment of page.attachments) {
      htmlFiles[`${htmlDir}/attachments/${page.id}/${attachment.filename}`] = attachment.filename.endsWith(".png")
        ? TINY_PNG
        : `attachment ${attachment.filename} for page ${page.id}\n`;
    }
  }

  return {
    "jira/project.json": `${JSON.stringify(jira.project, null, 2)}\n`,
    "jira/tickets.json": `${JSON.stringify(jira.tickets, null, 2)}\n`,
    "jira/sprints.json": `${JSON.stringify(jira.sprints, null, 2)}\n`,
    "jira/csv/export.csv": `${[csvHeader.join(","), ...csvRows].join("\n")}\n`,
    "confluence/space.json": `${JSON.stringify(confluence.space, null, 2)}\n`,
    "confluence/pages.json": `${JSON.stringify(confluence.pages, null, 2)}\n`,
    "manifest.json": `${JSON.stringify(manifest, null, 2)}\n`,
    ...htmlFiles,
  };
}

export async function writeFixtures(outDir: string, size: Size, seed: number): Promise<void> {
  const rendered = renderFixtures(buildModel(size, seed));
  await mkdir(outDir, { recursive: true });
  for (const [file, content] of Object.entries(rendered)) {
    const target = path.join(outDir, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}

/** Every file under `dir`, relative, sorted; used by the determinism test. */
export async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();
}

export async function readTree(dir: string): Promise<Record<string, string>> {
  const files = await listFiles(dir);
  const tree: Record<string, string> = {};
  for (const file of files) tree[file] = (await readFile(path.join(dir, file))).toString("base64");
  return tree;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const value = (flag: string): string | undefined => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const size = (value("--size") ?? "small") as Size;
  if (!(size in SIZES)) throw new Error(`Unknown size: ${size}`);
  const seed = Number(value("--seed") ?? 42);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const out = path.resolve(value("--out") ?? path.join(root, "tests/import/fixtures/demo", size));
  if (!value("--out")) await rm(out, { recursive: true, force: true });
  await writeFixtures(out, size, seed);
  console.log(`Wrote ${size} fixtures (seed ${seed}) to ${path.relative(root, out)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
