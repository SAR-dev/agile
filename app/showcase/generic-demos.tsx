"use client";

import { Info, Mail } from "lucide-react";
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
import { Section } from "./section";

const ROWS = Array.from({ length: 12 }, (_, i) => i + 1);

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
      <Section title={t("alertsConfirm")}>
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

      <Section title={t("switchesToggles")} nav={t("switchesTogglesNav")}>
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

      <Section title={t("cursors")} nav={t("cursorsNav")}>
        <div className="flex flex-wrap items-center gap-3">
          <Button>{t("save")}</Button>
          <Button disabled>{t("save")}</Button>
          <Input aria-label={t("email")} placeholder={t("emailPlaceholder")} className="max-w-56" />
          <span className="text-sm text-muted-foreground">{t("emailPrivacy")}</span>
        </div>
      </Section>

      <Section title={t("charts")}>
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

      <Section title={t("copyPagingSteps")} nav={t("copyPagingStepsNav")}>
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

      <Section title={t("commandPalette")}>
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
    </>
  );
}
