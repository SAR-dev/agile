import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { DocArticle } from "@/components/docs/doc-article";
import { SiteHeader } from "@/components/marketing/site-header";
import { renderDocMarkdown } from "@/lib/docs/render";
import { docFile, docSlugs, readDoc } from "@/lib/docs/site";

export const instant = false;

type Props = { params: Promise<{ slug: string[] }> };

export function generateStaticParams() {
  return docSlugs().map((slug) => ({ slug: slug.split("/") }));
}

export async function generateMetadata({ params }: Props) {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const doc = readDoc(slug.join("/"), locale);
  return { title: doc?.title ?? "Docs" };
}

/** One documentation page, in the viewer's language with an English fallback. */
export default async function DocPage({ params }: Props) {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const doc = readDoc(slug.join("/"), locale);
  if (!doc) notFound();
  const t = await getTranslations("docsSite");
  const html = renderDocMarkdown(doc.markdown, docFile(doc.slug));
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[900px] flex-col gap-4 px-5 py-12">
        <Link
          href="/docs"
          className="w-fit rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {t("backToIndex")}
        </Link>
        {!doc.translated && locale === "ja" ? (
          <p className="rounded-md bg-muted px-3 py-1.5 text-xs text-muted-foreground">{t("englishOnly")}</p>
        ) : null}
        {doc.stale ? (
          <p className="rounded-md bg-panel-warning-bg px-3 py-1.5 text-xs text-panel-warning-fg">{t("staleTranslation")}</p>
        ) : null}
        <DocArticle html={html} />
      </main>
    </div>
  );
}
