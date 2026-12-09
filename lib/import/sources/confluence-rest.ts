/**
 * Confluence REST reader (Cloud v1 and Server/DC share the shape).
 *
 * Reads a space's pages with their full version history, page comments and
 * attachment binaries, and converts storage-format bodies with the shared
 * converter. Paging follows `_links.next`.
 */
import { z } from "zod";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { storageToHtml } from "@/lib/import/convert/storage";
import type { ImportWarning } from "@/lib/import/types";
import { textFromJson } from "@/lib/wiki/content";
import type { NormalizedComment, NormalizedPage, NormalizedSpace } from "../normalized";
import type { AtlassianClient } from "./atlassian";

const User = z.object({
  displayName: z.string().default("Unknown"),
  email: z.string().nullish(),
});

const VersionBase = z.object({
  message: z.string().nullish(),
  by: User.nullish(),
  when: z.string().nullish(),
});
const Version = VersionBase.extend({ number: z.number().int() });
const CommentVersion = VersionBase.extend({ number: z.number().int().optional() });

const ContentSummary = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string().optional(),
  version: Version.optional(),
  ancestors: z.array(z.object({ id: z.string(), title: z.string().optional() })).optional(),
});
const ContentList = z.object({ results: z.array(ContentSummary), _links: z.object({ next: z.string().optional() }).optional() });
const ContentDetail = ContentSummary.extend({
  body: z.object({ storage: z.object({ value: z.string(), representation: z.string().optional() }).optional() }).optional(),
});
const VersionList = z.object({ results: z.array(Version) });
const CommentList = z.object({
  results: z.array(z.object({ id: z.union([z.string(), z.number()]), body: ContentDetail.shape.body, version: CommentVersion.optional() })),
});
const AttachmentList = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      metadata: z.object({ mediaType: z.string().optional() }).optional(),
      extensions: z.object({ fileSize: z.number().optional() }).optional(),
      _links: z.object({ download: z.string().optional() }).optional(),
    }),
  ),
});
const Space = z.object({
  key: z.string(),
  name: z.string(),
  description: z.object({ plain: z.object({ value: z.string().optional() }).optional() }).optional(),
});

export type RestReadOptions = { includeComments?: boolean; includeAttachments?: boolean };
export type RestReadResult = { space: NormalizedSpace; pages: NormalizedPage[]; warnings: ImportWarning[] };

function authorOf(user: z.infer<typeof User> | null | undefined) {
  return { displayName: user?.displayName ?? "Unknown", email: user?.email ?? undefined };
}

export async function readConfluenceRest(
  client: AtlassianClient,
  spaceKey: string,
  options: RestReadOptions = {},
): Promise<RestReadResult> {
  const warnings: ImportWarning[] = [];
  const space = Space.parse(await client.getJson(`/wiki/rest/api/space/${encodeURIComponent(spaceKey)}`));

  const summaries: z.infer<typeof ContentSummary>[] = [];
  let next: string | undefined = `/wiki/rest/api/content?spaceKey=${encodeURIComponent(spaceKey)}&type=page&expand=version&limit=50`;
  while (next) {
    const url = new URL(next, client.baseUrl);
    const page = ContentList.parse(await client.getJson(url.pathname, Object.fromEntries(url.searchParams)));
    summaries.push(...page.results);
    next = page._links?.next;
  }
  // Parents before children, whatever order the API returned.
  summaries.sort((a, b) => (a.ancestors?.length ?? 0) - (b.ancestors?.length ?? 0));

  const pages: NormalizedPage[] = [];
  for (const summary of summaries) {
    // --- versions -------------------------------------------------------------
    const versionList = VersionList.parse(await client.getJson(`/wiki/rest/api/content/${summary.id}/version`, { limit: 100 }));
    const versions = [];
    for (const version of versionList.results) {
      const detail = ContentDetail.parse(
        await client.getJson(`/wiki/rest/api/content/${summary.id}`, { version: version.number, expand: "body.storage" }),
      );
      const storage = detail.body?.storage?.value ?? "";
      const { html, warnings: storageWarnings } = storageToHtml(storage);
      for (const warning of storageWarnings) warnings.push({ ...warning, item: `${summary.id}/v${version.number}` });
      const { json } = htmlToTiptap(html);
      versions.push({
        number: version.number,
        title: detail.title,
        contentJson: json as Record<string, unknown>,
        author: authorOf(version.by),
        message: version.message ?? null,
        createdAt: version.when ? new Date(version.when) : new Date(),
      });
    }

    // --- comments -------------------------------------------------------------
    const comments: NormalizedComment[] = [];
    if (options.includeComments !== false) {
      const commentList = CommentList.parse(
        await client.getJson(`/wiki/rest/api/content/${summary.id}/child/comment`, { expand: "body.storage,version", limit: 100 }),
      );
      for (const comment of commentList.results) {
        const storage = comment.body?.storage?.value ?? "";
        const { html } = storageToHtml(storage);
        const { json } = htmlToTiptap(html);
        comments.push({
          externalId: String(comment.id),
          parentExternalId: null,
          bodyJson: json as Record<string, unknown>,
          bodyText: textFromJson(json),
          author: authorOf(comment.version?.by),
          createdAt: comment.version?.when ? new Date(comment.version.when) : new Date(),
        });
      }
    }

    // --- attachments ----------------------------------------------------------
    const attachments = [];
    if (options.includeAttachments !== false) {
      const attachmentList = AttachmentList.parse(
        await client.getJson(`/wiki/rest/api/content/${summary.id}/child/attachment`, { limit: 100 }),
      );
      for (const attachment of attachmentList.results) {
        const download = attachment._links?.download;
        if (!download) {
          warnings.push({ code: "attachment.no-download", message: `${attachment.title} has no download link`, item: summary.id });
          continue;
        }
        const url = new URL(download, client.baseUrl);
        attachments.push({ filename: attachment.title, bytes: await client.getBytes(url.pathname + url.search) });
      }
    }

    pages.push({
      externalId: summary.id,
      title: summary.title,
      parentExternalId: summary.ancestors?.at(-1)?.id ?? null,
      versions,
      comments,
      attachments,
    });
  }

  return {
    space: { key: space.key, name: space.name, description: space.description?.plain?.value ?? null },
    pages,
    warnings,
  };
}
