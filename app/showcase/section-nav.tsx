"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type NavItem = { id: string; title: string };

const SECTION_SELECTOR = "[data-showcase-section]";

/**
 * Finds every `Section` under the container and returns them in page order (each `Section` renders its own id).
 * The nav label is the short `data-showcase-nav` attribute when present, else the section's heading.
 */
function collectSections(container: HTMLElement): NavItem[] {
  const items: NavItem[] = [];
  for (const element of container.querySelectorAll<HTMLElement>(SECTION_SELECTOR)) {
    const title = element.dataset.showcaseNav?.trim() || element.querySelector("h2")?.textContent?.trim();
    if (!title || !element.id) continue;
    items.push({ id: element.id, title });
  }
  return items;
}

function goTo(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  window.history.replaceState(null, "", `#${id}`);
}

/**
 * Section index for the long showcase page: a sticky list beside the content on large screens and a sticky
 * "jump to" select on small ones. Sections (including those that mount later inside Suspense) are discovered from the DOM.
 */
export function ShowcaseNav({ contentId }: { contentId: string }) {
  const t = useTranslations("showcase");
  const [items, setItems] = useState<NavItem[]>([]);
  const [activeId, setActiveId] = useState<string>("");

  useEffect(() => {
    const container = document.getElementById(contentId);
    if (!container) return;
    let frame = 0;
    const scan = () => {
      frame = 0;
      const next = collectSections(container);
      setItems((prev) =>
        prev.length === next.length && prev.every((item, i) => item.id === next[i]?.id && item.title === next[i]?.title) ? prev : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(scan);
    };
    scan();
    const observer = new MutationObserver(schedule);
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [contentId]);

  useEffect(() => {
    if (items.length === 0) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = items.find((item) => visible.has(item.id));
        if (first) setActiveId(first.id);
      },
      { rootMargin: "-72px 0px -65% 0px" },
    );
    for (const item of items) {
      const element = document.getElementById(item.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [items]);

  if (items.length === 0) return <div className="lg:w-[200px]" aria-hidden="true" />;

  return (
    <>
      <div className="sticky top-0 z-20 -mx-5 border-b border-border bg-background/95 px-5 py-2 backdrop-blur lg:hidden">
        <Select value={activeId} onValueChange={goTo}>
          <SelectTrigger aria-label={t("jumpToSection")} className="w-full">
            <SelectValue placeholder={t("jumpToSection")} />
          </SelectTrigger>
          <SelectContent className="max-h-[60dvh]">
            {items.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <aside className="hidden lg:block">
        <nav aria-label={t("onThisPage")} className="sticky top-6 -mr-2 max-h-[calc(100dvh-3rem)] overflow-y-auto pr-2">
          <p className="mb-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("onThisPage")}</p>
          <ul className="flex flex-col border-l border-border">
            {items.map((item) => {
              const active = item.id === activeId;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    aria-current={active ? "location" : undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      goTo(item.id);
                      setActiveId(item.id);
                    }}
                    className={cn(
                      "-ml-px block border-l-2 py-1 pr-1 pl-3 text-xs leading-snug outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/30",
                      active
                        ? "border-primary font-medium text-foreground"
                        : "border-transparent text-muted-foreground hover:border-border-strong hover:text-foreground",
                    )}
                  >
                    {item.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}

/** Two-column page frame (section index + content) that collapses to one column below `lg`. */
export function ShowcaseLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 pb-12 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
      <ShowcaseNav contentId="showcase-content" />
      <div id="showcase-content" className="min-w-0 pt-8">
        {children}
      </div>
    </div>
  );
}
