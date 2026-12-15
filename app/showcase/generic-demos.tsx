"use client";

import { Info, Mail, Sparkles, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { BarChartCard, LineChartCard } from "@/components/ui/chart";
import { CHART_COLORS } from "@/components/ui/chart-colors";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Pagination, usePagination } from "@/components/ui/pagination";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Stepper } from "@/components/ui/stepper";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { snippetPartsOf } from "@/lib/search/snippet";
import { Section } from "./section";

const ROWS = Array.from({ length: 12 }, (_, i) => i + 1);

const EXPANDED_TERMS = ["login", "sign-in", "authentication", "session", "redirect"];

/** AI-expanded search terms the user can remove one by one; removing all offers a restore. */
function ExpandedQueryChips({ terms, onRemove, onReset }: { terms: string[]; onRemove: (term: string) => void; onReset: () => void }) {
  const t = useTranslations("showcase.generic");
  return (
    <div className="flex flex-col gap-1.5" data-slot="expanded-query-chips">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("expandedTerms")}</p>
      <p className="text-sm text-muted-foreground">{t("expandedTermsHint")}</p>
      {terms.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {terms.map((term) => (
            <span key={term} className="inline-flex items-center gap-1 rounded-full bg-secondary py-0.5 pr-1 pl-2.5 text-xs font-medium">
              {term}
              <button
                type="button"
                aria-label={t("removeTerm", { term })}
                onClick={() => onRemove(term)}
                className="flex size-4 items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <Button type="button" variant="secondary" size="sm" className="self-start" onClick={onReset}>
          {t("restoreTerms")}
        </Button>
      )}
    </div>
  );
}

/** Search-result excerpt with the (expanded) query terms highlighted as plain-text parts. */
function SearchResultSnippet({ snippet, terms }: { snippet: string; terms: string[] }) {
  const parts = snippetPartsOf(snippet, terms);
  return (
    <p className="text-sm text-muted-foreground" data-slot="search-result-snippet">
      {parts.map((part) =>
        part.highlight ? (
          <mark key={part.offset} className="rounded-sm bg-primary-subtle px-0.5 text-primary-strong">
            {part.text}
          </mark>
        ) : (
          <span key={part.offset}>{part.text}</span>
        ),
      )}
    </p>
  );
}

/** AI summary card: loading skeleton and provider-not-configured variants beside the ready summary. */
function AiSearchSummaryCard({ state }: { state: "loading" | "ready" | "not-configured" }) {
  const t = useTranslations("showcase.generic");
  if (state === "not-configured") {
    return (
      <Alert data-slot="ai-search-summary-card">
        <Sparkles />
        <div className="min-w-0">
          <AlertTitle>{t("aiNotConfigured")}</AlertTitle>
          <AlertDescription>{t("aiNotConfiguredBody")}</AlertDescription>
        </div>
      </Alert>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-card p-3" data-slot="ai-search-summary-card">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Sparkles className="size-4 text-muted-foreground" aria-hidden="true" /> {t("aiSummaryTitle")}
      </p>
      {state === "loading" ? (
        <div aria-busy="true" className="mt-2 flex flex-col gap-1.5">
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> {t("aiSummaryLoading")}
          </span>
          <div className="h-3 w-full animate-pulse rounded bg-muted" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
        </div>
      ) : (
        <p className="mt-1.5 text-sm text-muted-foreground">{t("aiSummaryBody")}</p>
      )}
    </div>
  );
}

/**
 * Mounts its children once the box is on screen. cmdk selects its first item on mount and calls `scrollIntoView`,
 * which would otherwise scroll the whole page to the palette demo on load.
 */
function MountWhenVisible({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={className}>
      {visible ? children : null}
    </div>
  );
}

export default function GenericShowcase() {
  const t = useTranslations("showcase.generic");
  const ts = useTranslations("showcase");
  const tc = useTranslations("common");
  const [_tags, _setTags] = useState(["ana"]);
  const [switchOn, setSwitchOn] = useState(true);
  const [expandedTerms, setExpandedTerms] = useState<string[]>(EXPANDED_TERMS);
  const [view, setView] = useState("list");
  const [_open, _setOpen] = useState(true);
  const paging = usePagination(ROWS, 5);

  const chartData = [
    { name: t("days.mon"), actual: 12, ideal: 14 },
    { name: t("days.tue"), actual: 11, ideal: 12 },
    { name: t("days.wed"), actual: 9, ideal: 10 },
    { name: t("days.thu"), actual: 9, ideal: 8 },
    { name: t("days.fri"), actual: 6, ideal: 6 },
  ];

  return (
    <>
      <Section title={t("alertsConfirm")} group="foundations">
        <div className="grid max-w-2xl gap-2">
          <Alert>
            <Info />
            <div className="min-w-0">
              <AlertTitle>{t("headsUp")}</AlertTitle>
              <AlertDescription>{t("archivedReadOnly")}</AlertDescription>
            </div>
          </Alert>
          <Alert variant="destructive">
            <Mail />
            <div className="min-w-0">
              <AlertTitle>{t("deliveryFailed")}</AlertTitle>
              <AlertDescription>{t("inviteEmailFailed")}</AlertDescription>
            </div>
          </Alert>
          <div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive">{t("removeMember")}</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("removeMemberTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>{t("removeMemberDescription")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                  <AlertDialogAction>{t("remove")}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </Section>

      <Section title={t("switchesToggles")} nav={t("switchesTogglesNav")} group="foundations">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2 text-sm">
            <Switch aria-label={t("notifications")} checked={switchOn} onCheckedChange={setSwitchOn} /> {t("notifications")}
          </span>
          <ToggleGroup type="single" value={view} onValueChange={setView}>
            <ToggleGroupItem value="list">{t("list")}</ToggleGroupItem>
            <ToggleGroupItem value="board">{t("board")}</ToggleGroupItem>
          </ToggleGroup>
          <div className="w-32">
            <Progress value={65} aria-label={tc("progress")} />
          </div>
          <Spinner />
        </div>
      </Section>

      <Section title={t("cursors")} nav={t("cursorsNav")} group="foundations">
        <div className="flex flex-wrap items-center gap-3">
          <Button>{t("save")}</Button>
          <Button disabled>{t("save")}</Button>
          <Input aria-label={t("email")} placeholder={t("emailPlaceholder")} className="max-w-56" />
          <span className="text-sm text-muted-foreground">{t("emailPrivacy")}</span>
        </div>
      </Section>

      <Section title={t("charts")} group="foundations">
        <div className="grid gap-4 md:grid-cols-2">
          <LineChartCard
            data={chartData}
            series={[
              { key: "actual", label: t("actual"), color: CHART_COLORS.primary },
              { key: "ideal", label: t("ideal"), color: CHART_COLORS.todo },
            ]}
          />
          <BarChartCard data={chartData} series={[{ key: "actual", label: t("points"), color: CHART_COLORS.progress }]} />
        </div>
      </Section>

      <Section title={t("copyPagingSteps")} nav={t("copyPagingStepsNav")} group="foundations">
        <div className="flex max-w-md flex-col gap-4">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{t("copyExample")}</span>
            <CopyButton value={t("copyExample")} />
          </div>
          <Pagination
            page={paging.page}
            pageCount={paging.pageCount}
            from={paging.from}
            to={paging.to}
            total={paging.total}
            onPageChange={paging.setPage}
          />
          <Stepper
            steps={[
              { id: "scan", label: t("stepScan") },
              { id: "confirm", label: t("stepConfirm") },
              { id: "save", label: t("stepSave") },
            ]}
            current={1}
          />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => toast.success(t("toastSaved"))}>
              {t("showToasts")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => toast.error(t("toastFailed"))}>
              {t("toastFailed")}
            </Button>
          </div>
        </div>
      </Section>

      <Section title={t("commandPalette")} group="foundations">
        <MountWhenVisible className="h-56 max-w-md">
          <Command className="h-full rounded-xl border border-border">
            <CommandInput placeholder={t("commandPlaceholder")} />
            <CommandList>
              <CommandEmpty>{t("noResults")}</CommandEmpty>
              <CommandGroup heading={t("actions")}>
                <CommandItem>
                  {t("createIssue")} <CommandShortcut>{t("shortcutC")}</CommandShortcut>
                </CommandItem>
                <CommandItem>
                  {t("goToBoard")} <CommandShortcut>{t("shortcutGB")}</CommandShortcut>
                </CommandItem>
              </CommandGroup>
              <CommandGroup heading={t("issues")}>
                <CommandItem>ENG-38 {ts("sampleSixBox")}</CommandItem>
                <CommandItem>ENG-41 {ts("sampleRateLimit")}</CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </MountWhenVisible>
      </Section>

      <Section title={t("semanticTitle")} nav={t("semanticNav")} group="misc">
        <div className="grid max-w-2xl gap-4">
          <ExpandedQueryChips
            terms={expandedTerms}
            onRemove={(term) => setExpandedTerms((current) => current.filter((x) => x !== term))}
            onReset={() => setExpandedTerms(EXPANDED_TERMS)}
          />
          <div>
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("searchSnippet")}</p>
            <div className="mt-1.5 rounded-lg border border-border bg-card p-3">
              <SearchResultSnippet
                snippet="The login redirect loop starts when the session cookie expires mid-navigation; sign-in then loops back to the dashboard."
                terms={expandedTerms}
              />
            </div>
          </div>
          <AiSearchSummaryCard state="ready" />
          <AiSearchSummaryCard state="loading" />
          <AiSearchSummaryCard state="not-configured" />
        </div>
      </Section>
    </>
  );
}
