"use client";

import { BookOpen } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

export function IssueMentionedIn({ ws, pages }: { ws: string; pages: { pageId: string; spaceKey: string; title: string }[] }) {
  const t = useTranslations("issues");
  if (pages.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">{t("mentionedIn")}</h2>
      <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
        {pages.map((page) => (
          <li key={page.pageId}>
            <Link
              href={`/w/${ws}/wiki/${page.spaceKey}/${page.pageId}`}
              className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent"
            >
              <BookOpen className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{page.title}</span>
              <span className="text-xs text-muted-foreground">{page.spaceKey}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
