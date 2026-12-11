"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Info, Mail, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import { AvatarGroup } from "@/components/ui/avatar-group";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { BarChartCard, LineChartCard } from "@/components/ui/chart";
import { CHART_COLORS } from "@/components/ui/chart-colors";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Combobox } from "@/components/ui/combobox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { CopyButton } from "@/components/ui/copy-button";
import { DatePicker } from "@/components/ui/date-picker";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";
import { IssueKey } from "@/components/ui/issue-meta";
import { Kbd } from "@/components/ui/kbd";
import { StatusLozenge } from "@/components/ui/lozenge";
import { MultiSelect } from "@/components/ui/multi-select";
import { Pagination, usePagination } from "@/components/ui/pagination";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { StatTile } from "@/components/ui/stat-tile";
import { Stepper } from "@/components/ui/stepper";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Section } from "./section";

const OPTIONS = [
  { value: "ana", label: "Ana Novak" },
  { value: "kenji", label: "Kenji Tanaka" },
  { value: "rafi", label: "Rafi Sayed" },
];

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
  const [combobox, setCombobox] = useState("ana");
  const [tags, setTags] = useState(["ana"]);
  const [date, setDate] = useState<Date | undefined>();
  const [switchOn, setSwitchOn] = useState(true);
  const [view, setView] = useState("list");
  const [open, setOpen] = useState(true);
  const paging = usePagination(ROWS, 5);

  const formSchema = z.object({ email: z.string().email(t("enterValidEmail")) });
  type FormValues = z.infer<typeof formSchema>;
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { email: "" } });

  const chartData = [
    { name: t("days.mon"), actual: 12, ideal: 14 },
    { name: t("days.tue"), actual: 11, ideal: 12 },
    { name: t("days.wed"), actual: 9, ideal: 10 },
    { name: t("days.thu"), actual: 9, ideal: 8 },
    { name: t("days.fri"), actual: 6, ideal: 6 },
  ];

  return (
    <>
      <Section title={t("formValidation")}>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(() => toast.success(t("formSubmitted")))} className="grid max-w-sm gap-3">
            <FormField<FormValues>
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("email")}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t("emailPlaceholder")} />
                  </FormControl>
                  <FormDescription>{t("emailPrivacy")}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="justify-self-end">
              {t("save")}
            </Button>
          </form>
        </Form>
      </Section>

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

      <Section title={t("comboboxMultiDate")}>
        <div className="grid max-w-sm gap-3">
          <Combobox options={OPTIONS} value={combobox} onValueChange={setCombobox} placeholder={t("pickAssignee")} />
          <MultiSelect options={OPTIONS} values={tags} onValuesChange={setTags} placeholder={t("addWatchers")} />
          <DatePicker value={date} onChange={setDate} />
          <Calendar selected={date} onSelect={setDate} />
        </div>
      </Section>

      <Section title={t("switchesToggles")}>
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

      <Section title={t("cursors")}>
        <div className="flex flex-wrap items-center gap-3">
          <Button>{t("save")}</Button>
          <Button disabled>{t("save")}</Button>
          <Input aria-label={t("email")} placeholder={t("emailPlaceholder")} className="max-w-56" />
          <span className="text-sm text-muted-foreground">{t("emailPrivacy")}</span>
        </div>
      </Section>

      <Section title={t("breadcrumbKbd")}>
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="#">{t("workspace")}</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbEllipsis />
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>ENG-42</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Kbd>{t("shortcutCommandK")}</Kbd>
          <Kbd>{t("shortcutGB")}</Kbd>
          <AvatarGroup
            users={[
              { id: "1", name: "Ana Novak" },
              { id: "2", name: "Kenji Tanaka" },
              { id: "3", name: "Rafi Sayed" },
              { id: "4", name: "Jo Lee" },
            ]}
          />
          <StatTile label={t("pointsDone")} value="34" hint={t("of50InSprint")} icon={<Star />} />
        </div>
      </Section>

      <Section title={t("scrollContext")}>
        <div className="flex flex-wrap gap-3">
          <ScrollArea className="h-24 w-64 rounded-lg border border-border p-2 text-sm">
            {ROWS.map((row) => (
              <div key={row} className="h-7">
                {t("row", { number: row })}
              </div>
            ))}
          </ScrollArea>
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <Button variant="secondary" className="h-24">
                {t("rightClickMe")}
              </Button>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuLabel>{t("issueActions")}</ContextMenuLabel>
              <ContextMenuItem>{t("copyLink")}</ContextMenuItem>
              <ContextMenuCheckboxItem checked>{t("watch")}</ContextMenuCheckboxItem>
              <ContextMenuSeparator />
              <ContextMenuItem variant="destructive">{t("delete")}</ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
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

      <Section title={t("collapsible")}>
        <Collapsible open={open} onOpenChange={setOpen} className="max-w-md rounded-lg border border-border bg-card">
          <CollapsibleTrigger className="flex h-8 w-full items-center justify-between px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/30">
            {t("backlogThreeIssues")}
            <ChevronDown className={open ? "size-4 rotate-180 transition-transform" : "size-4 transition-transform"} />
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t border-border px-3 py-2 text-muted-foreground">{t("collapsibleBody")}</CollapsibleContent>
        </Collapsible>
      </Section>

      <Section title={t("hoverCard")}>
        <div className="flex flex-wrap items-center gap-3">
          <HoverCard>
            <HoverCardTrigger asChild>
              <a
                href="#hover-card"
                className="rounded-md px-1 text-sm underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <IssueKey projectKey="ENG" number={38} />
              </a>
            </HoverCardTrigger>
            <HoverCardContent>
              <p className="text-sm font-semibold">{t("hoverIssueTitle")}</p>
              <div className="mt-1.5">
                <StatusLozenge category="doing" />
              </div>
            </HoverCardContent>
          </HoverCard>
          <Separator orientation="vertical" className="h-5" />
          <span className="text-muted-foreground">{t("hoverHint")}</span>
        </div>
        <Separator />
      </Section>

      <Section title={t("copyPagingSteps")}>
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
