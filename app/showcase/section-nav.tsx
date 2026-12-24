"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { isShowcaseGroupId, SHOWCASE_GROUPS, type ShowcaseGroupId } from "./groups";

type NavItem = { id: string; title: string; group: ShowcaseGroupId };
type NavGroup = { id: ShowcaseGroupId; label: string; items: NavItem[] };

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
    const group = element.dataset.showcaseGroup;
    items.push({ id: element.id, title, group: isShowcaseGroupId(group) ? group : "misc" });
  }
  return items;
}

/** Buckets items under their group heading (groups in `SHOWCASE_GROUPS` order, items in page order). */
function buildGroups(items: NavItem[], labels: Record<ShowcaseGroupId, string>): NavGroup[] {
  const groups: NavGroup[] = [];
  for (const group of SHOWCASE_GROUPS) {
    const matching = items.filter((item) => item.group === group.id);
    if (matching.length > 0) groups.push({ id: group.id, label: labels[group.id], items: matching });
  }
  return groups;
}

function goTo(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  window.history.replaceState(null, "", `#${id}`);
}

/**
 * Section index for the long showcase page: a sticky grouped list beside the content on large screens and a
 * sticky "jump to" select on small ones. Sections (including those that mount later inside Suspense) are
 * discovered from the DOM.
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
        prev.length === next.length &&
        prev.every((item, i) => item.id === next[i]?.id && item.title === next[i]?.title && item.group === next[i]?.group)
          ? prev
          : next,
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

  const labels: Record<ShowcaseGroupId, string> = {
    foundations: t("groupFoundations"),
    tickets: t("groupTickets"),
    board: t("groupBoard"),
    wiki: t("groupWiki"),
    home: t("groupHome"),
    workflow: t("groupWorkflow"),
    settings: t("groupSettings"),
    auth: t("groupAuth"),
    misc: t("groupMisc"),
  };
  const groups = buildGroups(items, labels);

  if (items.length === 0) return <div className="lg:w-[200px]" aria-hidden="true" />;

  return (
    <>
      <div className="sticky top-0 z-20 -mx-5 flex gap-2 border-b border-border bg-background/95 px-5 py-2 backdrop-blur lg:hidden">
        <Select value={activeId} onValueChange={goTo}>
          <SelectTrigger aria-label={t("jumpToSection")} className="w-full">
            <SelectValue placeholder={t("jumpToSection")} />
          </SelectTrigger>
          <SelectContent className="max-h-[60dvh]">
            {groups.map((group) => (
              <SelectGroup key={group.id}>
                <SelectLabel>{group.label}</SelectLabel>
                {group.items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.title}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      <aside className="hidden lg:block">
        <div className="sticky top-6 flex max-h-[calc(100dvh-3rem)] flex-col gap-3">
          <nav aria-label={t("onThisPage")} className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
            <ul className="flex flex-col gap-4">
              {groups.map((group) => (
                <li key={group.id}>
                  <p
                    id={`showcase-nav-${group.id}`}
                    className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
                  >
                    {group.label}
                  </p>
                  <ul aria-labelledby={`showcase-nav-${group.id}`} className="flex flex-col border-l border-border">
                    {group.items.map((item) => {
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
                </li>
              ))}
            </ul>
          </nav>
        </div>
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
