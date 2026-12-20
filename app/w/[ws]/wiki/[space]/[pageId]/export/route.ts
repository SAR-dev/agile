import { getTranslations } from "next-intl/server";
import { getCtx } from "@/lib/permissions/ctx";
import { pageLinkIdsFromJson } from "@/lib/wiki/content";
import { markdownFromJson } from "@/lib/wiki/markdown";
import { resolvePageLinks } from "@/lib/wiki/page-links";
import { getPage } from "@/lib/wiki/read-model";
import * as workspaceService from "@/lib/workspaces/service";

/**
 * Markdown download of one page. Same authorization as reading it (the
 * workspace is resolved for the caller and the page ACL runs in getPage);
 * page links resolve to the labels the viewer is allowed to see.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceKey, pageId } = await params;
  const ctx = await getCtx();
  if (!ctx) return new Response("Unauthorized", { status: 401 });
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => null);
  if (!workspace) return new Response("Not found", { status: 404 });
  const page = await getPage(ctx, workspace.id, spaceKey, pageId, { countView: false }).catch(() => null);
  if (!page) return new Response("Not found", { status: 404 });

  const [t, targets] = await Promise.all([
    getTranslations("wikiPage"),
    resolvePageLinks(ctx, workspace.id, pageLinkIdsFromJson(page.contentJson)),
  ]);
  const pageLinks = new Map<string, { label: string; href?: string }>();
  for (const [id, target] of targets) {
    if (target.state === "ok") {
      pageLinks.set(id, {
        label: target.archived ? t("pageLinkArchived", { title: target.title }) : target.title,
        href: `/w/${ws}/wiki/${target.spaceKey}/${id}`,
      });
      continue;
    }
    pageLinks.set(id, {
      label:
        target.state === "restricted" ? t("pageLinkRestricted") : target.state === "deleted" ? t("pageLinkDeleted") : t("pageLinkMissing"),
    });
  }

  const body = `# ${page.title}\n\n${markdownFromJson(page.contentJson, { pageLinks })}\n`;
  const asciiName =
    page.title
      .normalize("NFKD")
      .replace(/[^\x20-\x7E]/g, "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "page";
  return new Response(body, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${asciiName}.md"; filename*=UTF-8''${encodeURIComponent(`${page.title}.md`)}`,
    },
  });
}
