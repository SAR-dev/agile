import { BookOpen } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { listDocs } from "@/lib/docs/site";

export const instant = false;

export async function generateMetadata() {
  const t = await getTranslations("docsSite");
  return { title: t("metadata.title"), description: t("metadata.description") };
}

/** Public documentation index: every docs/*.md file, plus the illustrated Docker guide. */
export default async function DocsPage() {
  const t = await getTranslations("docsSite");
  const docs = listDocs();
  return (
    <main className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-5 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold md:text-3xl">{t("title")}</h1>
        <p className="max-w-[640px] text-base text-muted-foreground">{t("body")}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        <li>
          <Link
            href="/docs/docker"
            className="flex h-full flex-col gap-1 rounded-lg border border-primary/40 bg-primary-subtle p-4 outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <span className="flex items-center gap-2 font-medium">
              <BookOpen aria-hidden="true" className="size-4" /> {t("dockerGuide")}
            </span>
            <span className="text-sm text-muted-foreground">{t("dockerGuideBody")}</span>
          </Link>
        </li>
        {docs
          .filter((doc) => doc.slug !== "docker")
          .map((doc) => (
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
    </main>
  );
}
