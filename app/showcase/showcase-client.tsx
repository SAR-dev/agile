"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { toast } from "sonner";
import { SiteNavbar } from "@/components/shell/site-navbar";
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
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FilterField, FilterSheet } from "@/components/ui/filter-sheet";
import { Input } from "@/components/ui/input";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TicketKey } from "@/components/ui/ticket-meta";
import { PageFrameDemos } from "./page-frame-demos";
import { Section } from "./section";
import { ShowcaseLayout } from "./section-nav";
import {
  ButtonVariants,
  CompositeVariants,
  FeedbackVariants,
  FieldVariants,
  StatusVariants,
  TicketCardVariants,
  VariantIndex,
} from "./variant-demos";

// Each demo section (recharts, both editors, ...) loads as its own chunk
// instead of one static bundle for the whole catalogue.
const demoLoading = () => <Skeleton className="h-64 w-full rounded-lg border border-border" />;
const AuthShowcase = dynamic(() => import("./auth-demos").then((m) => m.AuthShowcase), { ssr: false, loading: demoLoading });
const BoardShowcase = dynamic(() => import("./board-demos"), { ssr: false, loading: demoLoading });
const GanttShowcase = dynamic(() => import("./gantt-demos").then((m) => m.GanttShowcase), { ssr: false, loading: demoLoading });
const GenericShowcase = dynamic(() => import("./generic-demos"), { ssr: false, loading: demoLoading });
const TicketsShowcase = dynamic(() => import("./tickets-demos"), { ssr: false, loading: demoLoading });
const NotificationsHomeShowcase = dynamic(() => import("./notifications-home-demos"), { ssr: false, loading: demoLoading });
const SettingsShowcase = dynamic(() => import("./settings-demos"), { ssr: false, loading: demoLoading });
const SystemShowcase = dynamic(() => import("./system-demos"), { ssr: false, loading: demoLoading });
const MiscShowcase = dynamic(() => import("./misc-demos"), { ssr: false, loading: demoLoading });
const WorkflowShowcase = dynamic(() => import("./workflow-demos"), { ssr: false, loading: demoLoading });
const ExtensionsShowcase = dynamic(() => import("./extensions-demos"), { ssr: false, loading: demoLoading });
const WikiShowcase = dynamic(() => import("./wiki-demos"), { ssr: false, loading: demoLoading });

export function Showcase({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("showcase");
  const tg = useTranslations("showcase.generic");
  const ti = useTranslations("tickets");
  return (
    <>
      <SiteNavbar languageSwitcher={!signedIn} themeSwitcher />
      <ShowcaseLayout>
        <h1 className="text-2xl font-semibold text-balance">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
        <VariantIndex />
        <PageFrameDemos />

        <ButtonVariants />
        <FieldVariants />
        <StatusVariants />
        <FeedbackVariants />
        <CompositeVariants />
        <TicketCardVariants />

        <Section title={t("table")} group="foundations">
          <Table containerClassName="rounded-lg border border-border bg-card px-1">
            <TableHeader>
              <TableRow>
                <TableHead>{t("keyColumn")}</TableHead>
                <TableHead>{t("titleColumn")}</TableHead>
                <TableHead>{t("statusColumn")}</TableHead>
                <TableHead>{t("assigneeColumn")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>
                  <TicketKey projectKey="ENG" number={41} />
                </TableCell>
                <TableCell className="min-w-32 whitespace-normal">{t("sampleRateLimit")}</TableCell>
                <TableCell>
                  <StatusLozenge category="todo" />
                </TableCell>
                <TableCell>
                  <UserAvatar name="Ana Novak" />
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>
                  <TicketKey projectKey="ENG" number={38} />
                </TableCell>
                <TableCell className="min-w-32 whitespace-normal">{t("sampleSixBox")}</TableCell>
                <TableCell>
                  <StatusLozenge category="doing" />
                </TableCell>
                <TableCell>
                  <UserAvatar name="Rafi Sayed" />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Section>

        <Section title={t("tabs")} group="foundations">
          <Tabs defaultValue="comments">
            <TabsList>
              <TabsTrigger value="comments">{t("comments")}</TabsTrigger>
              <TabsTrigger value="activity">{t("activity")}</TabsTrigger>
            </TabsList>
            <TabsContent value="comments" className="pt-3 text-muted-foreground">
              {t("commentsGoHere")}
            </TabsContent>
            <TabsContent value="activity" className="pt-3 text-muted-foreground">
              {t("activityGoesHere")}
            </TabsContent>
          </Tabs>
        </Section>

        <Section title={t("overlays")} group="foundations">
          <div className="flex flex-wrap items-center gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary">{t("dialog")}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t("archiveProjectTitle")}</DialogTitle>
                  <DialogDescription>{t("archiveProjectDescription")}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="secondary">{t("cancel")}</Button>
                  <Button variant="destructive">{t("archive")}</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <FilterSheet
              active={[{ key: "assignee", label: ti("assignee") }]}
              initial={{ assignee: "demo" as string }}
              onApply={(values) => toast.success(Object.keys(values).join(", ") || "-")}
            >
              {(draft, set) => (
                <FilterField id="showcase-filter-assignee" label={ti("assignee")}>
                  <Input
                    id="showcase-filter-assignee"
                    value={draft.assignee ?? ""}
                    onChange={(event) => set("assignee", event.target.value)}
                  />
                </FilterField>
              )}
            </FilterSheet>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">{t("ticketPanelSheet")}</Button>
              </SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>{t("sheetTitle")}</SheetTitle>
                  <SheetDescription>{t("sheetDescription")}</SheetDescription>
                </SheetHeader>
              </SheetContent>
            </Sheet>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary">{t("menu")}</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>{t("copyLink")}</DropdownMenuItem>
                <DropdownMenuItem>{t("moveToSprint")}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">{t("delete")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="secondary">{t("popover")}</Button>
              </PopoverTrigger>
              <PopoverContent>{t("popoverContent")}</PopoverContent>
            </Popover>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="secondary">{tg("removeMember")}</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{tg("removeMemberTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>{tg("removeMemberDescription")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{tg("cancel")}</AlertDialogCancel>
                  <AlertDialogAction>{tg("remove")}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button variant="ghost">{t("tooltip")}</Button>
            <Button
              variant="secondary"
              onClick={() => toast.success(t("ticketCreated"), { action: { label: t("undo"), onClick: () => undefined } })}
            >
              {t("toast")}
            </Button>
          </div>
        </Section>

        <GenericShowcase />
        <TicketsShowcase />
        <BoardShowcase />
        <GanttShowcase />
        <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loadingWikiDemos")}</p>}>
          <WikiShowcase />
        </Suspense>
        <NotificationsHomeShowcase />
        <MiscShowcase />
        <WorkflowShowcase />
        <ExtensionsShowcase />
        <SettingsShowcase />
        <SystemShowcase />
        <AuthShowcase />
      </ShowcaseLayout>
    </>
  );
}
