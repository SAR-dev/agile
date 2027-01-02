import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/marketing/site-header";
import { GUIDE_SLUG, listDocs } from "@/lib/docs/site";

export const instant = false;

export async function generateMetadata() {
  const t = await getTranslations("docsSite");
  return { title: t("metadata.title"), description: t("metadata.description") };
}

/** Public documentation index: every user-facing docs/*.md file. */
export default async function DocsPage() {
  const [t, locale] = await Promise.all([getTranslations("docsSite"), getLocale()]);
  const all = listDocs(locale);
  const docs = all.filter((doc) => !doc.slug.includes("/"));
  const guide = all.find((doc) => doc.slug === GUIDE_SLUG);
  const parts = all.filter((doc) => doc.slug.includes("/") && doc.slug !== GUIDE_SLUG);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-5 py-12">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold md:text-3xl">{t("title")}</h1>
          <p className="max-w-[640px] text-base text-muted-foreground">{t("body")}</p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {docs.map((doc) => (
            <li key={doc.slug}>
              <Link
                href={`/docs/${doc.slug}`}
                className="flex h-full flex-col gap-1 rounded-lg border border-border bg-card p-4 outline-none hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span className="font-medium">{doc.title}</span>
                {doc.summary ? <span className="line-clamp-2 text-sm text-muted-foreground">{doc.summary}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
        {guide ? (
          <section className="mt-4 flex flex-col gap-3">
            <h2 className="text-xl font-semibold">
              <Link href={`/docs/${guide.slug}`} className="hover:underline">
                {guide.title}
              </Link>
            </h2>
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {parts.map((doc) => (
                <li key={doc.slug} className="border-t border-border">
                  <Link href={`/docs/${doc.slug}`} className="block py-2.5 hover:underline">
                    {doc.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </div>
  );
}
