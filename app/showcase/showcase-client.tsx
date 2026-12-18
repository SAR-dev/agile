"use client";

import { Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { IssueCard } from "@/components/issues/issue-card";
import { SiteNavbar } from "@/components/shell/site-navbar";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { IssueKey, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GroupChips } from "./group-chips";
import { type ShowcaseGroupChoice, ShowcaseGroupContext } from "./groups";
import { Section } from "./section";
import { ShowcaseLayout } from "./section-nav";

// Each demo section (recharts, both editors, ...) loads as its own chunk
// instead of one static bundle for the whole catalogue.
const demoLoading = () => <Skeleton className="h-64 w-full rounded-lg border border-border" />;
const AuthShowcase = dynamic(() => import("./auth-demos").then((m) => m.AuthShowcase), { ssr: false, loading: demoLoading });
const BoardShowcase = dynamic(() => import("./board-demos"), { ssr: false, loading: demoLoading });
const GanttShowcase = dynamic(() => import("./gantt-demos").then((m) => m.GanttShowcase), { ssr: false, loading: demoLoading });
const GenericShowcase = dynamic(() => import("./generic-demos"), { ssr: false, loading: demoLoading });
const IssuesShowcase = dynamic(() => import("./issues-demos"), { ssr: false, loading: demoLoading });
// Playgrounds share one chunk; each export mounts under the gallery it belongs to.
const ButtonPlaygrounds = dynamic(() => import("./playground-demos").then((m) => m.ButtonPlaygrounds), {
  ssr: false,
  loading: demoLoading,
});
const FieldPlaygrounds = dynamic(() => import("./playground-demos").then((m) => m.FieldPlaygrounds), { ssr: false, loading: demoLoading });
const StatusPlaygrounds = dynamic(() => import("./playground-demos").then((m) => m.StatusPlaygrounds), {
  ssr: false,
  loading: demoLoading,
});
const FeedbackPlaygrounds = dynamic(() => import("./playground-demos").then((m) => m.FeedbackPlaygrounds), {
  ssr: false,
  loading: demoLoading,
});
const CompositePlaygrounds = dynamic(() => import("./playground-demos").then((m) => m.CompositePlaygrounds), {
  ssr: false,
  loading: demoLoading,
});
const IssueCardPlaygrounds = dynamic(() => import("./playground-demos").then((m) => m.IssueCardPlaygrounds), {
  ssr: false,
  loading: demoLoading,
});
const OverlayPlaygrounds = dynamic(() => import("./playground-demos").then((m) => m.OverlayPlaygrounds), {
  ssr: false,
  loading: demoLoading,
});
const NotificationsHomeShowcase = dynamic(() => import("./notifications-home-demos"), { ssr: false, loading: demoLoading });
const SettingsShowcase = dynamic(() => import("./settings-demos"), { ssr: false, loading: demoLoading });
const SystemShowcase = dynamic(() => import("./system-demos"), { ssr: false, loading: demoLoading });
const SharedUiShowcase = dynamic(() => import("./shared-ui-demos"), { ssr: false, loading: demoLoading });
const SharedUiShowcase2 = dynamic(() => import("./shared-ui-demos-2"), { ssr: false, loading: demoLoading });
const SharedUiExtensionsShowcase = dynamic(() => import("./shared-ui-demos-extra"), { ssr: false, loading: demoLoading });
const WikiShowcase = dynamic(() => import("./wiki-demos"), { ssr: false, loading: demoLoading });

const PRIORITIES: Priority[] = ["highest", "high", "medium", "low"];

export function Showcase({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("showcase");
  const te = useTranslations("enums");
  const [group, setGroup] = useState<ShowcaseGroupChoice>("all");
  return (
    <ShowcaseGroupContext.Provider value={group}>
      <SiteNavbar languageSwitcher={!signedIn} />
      <ShowcaseLayout>
        <h1 className="text-2xl font-semibold text-balance">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
        <GroupChips value={group} onChange={setGroup} />

        <Section title={t("buttons")} group="foundations">
          <div className="flex flex-wrap items-center gap-2">
            <Button>{t("create")}</Button>
            <Button variant="secondary">{t("secondary")}</Button>
            <Button variant="subtle">{t("subtle")}</Button>
            <Button variant="ghost">{t("ghost")}</Button>
            <Button variant="destructive">{t("delete")}</Button>
            <Button variant="link">{t("link")}</Button>
            <Button size="sm">{t("small")}</Button>
            <Button size="icon" variant="secondary" aria-label={t("add")}>
              <Plus />
            </Button>
            <Button disabled>{t("disabled")}</Button>
          </div>
        </Section>

        <ButtonPlaygrounds />

        <Section title={t("fields")} group="foundations">
          <div className="grid max-w-md gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="name">{t("name")}</Label>
              <Input id="name" placeholder={t("yourName")} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bad">{t("emailInvalid")}</Label>
              <Input id="bad" aria-invalid defaultValue="ana@" />
            </div>
            <Select defaultValue="in_progress">
              <SelectTrigger aria-label={t("status")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todo">{te("issueStatus.todo")}</SelectItem>
                <SelectItem value="in_progress">{te("issueStatus.in_progress")}</SelectItem>
                <SelectItem value="done">{te("issueStatus.done")}</SelectItem>
              </SelectContent>
            </Select>
            <Textarea placeholder={t("description")} />
            <div className="flex items-center gap-2">
              <Checkbox id="c1" defaultChecked />
              <Label htmlFor="c1">{t("emailMentions")}</Label>
            </div>
          </div>
        </Section>

        <FieldPlaygrounds />

        <Section title={t("lozenges")} nav={t("lozengesNav")} group="foundations">
          <div className="flex flex-wrap items-center gap-3">
            <StatusLozenge category="todo" />
            <StatusLozenge category="doing" />
            <StatusLozenge category="done" />
            <Lozenge>{t("authLabel")}</Lozenge>
            <Lozenge tone="danger">{t("blocked")}</Lozenge>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {PRIORITIES.map((p) => (
              <span key={p} className="flex items-center gap-1 text-xs">
                <PriorityIcon priority={p} />
                {te(`priority.${p}`)}
              </span>
            ))}
            <TypeDot type="story" />
            <TypeDot type="bug" />
            <TypeDot type="task" />
            <TypeDot type="epic" />
            <IssueKey projectKey="ENG" number={42} />
            <UserAvatar name="Rafi Sayed" />
            <UserAvatar name="Ana Novak" />
            <UserAvatar name="Kenji Tanaka" />
          </div>
        </Section>

        <StatusPlaygrounds />

        <Section title={t("issueCard")} group="issues">
          <div className="max-w-xs">
            <IssueCard
              projectKey="ENG"
              number={38}
              title={t("sampleIssueTitle")}
              type="story"
              priority="high"
              points={5}
              epic={t("authLabel")}
              assignee={{ id: "u1", name: "Rafi Sayed" }}
            />
          </div>
        </Section>

        <IssueCardPlaygrounds />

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
                  <IssueKey projectKey="ENG" number={41} />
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
                  <IssueKey projectKey="ENG" number={38} />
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
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">{t("issuePanelSheet")}</Button>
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
            <Button variant="ghost">{t("tooltip")}</Button>
            <Button
              variant="secondary"
              onClick={() => toast.success(t("issueCreated"), { action: { label: t("undo"), onClick: () => undefined } })}
            >
              {t("toast")}
            </Button>
          </div>
        </Section>

        <OverlayPlaygrounds />

        <Section title={t("emptyAndLoading")} group="foundations">
          <EmptyState title={t("noIssuesMatch")} action={<Button variant="secondary">{t("clearFilters")}</Button>} />
          <div className="grid grid-cols-1 gap-2">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
            <Skeleton className="h-8 w-2/3" />
          </div>
        </Section>

        <FeedbackPlaygrounds />

        <GenericShowcase />
        <CompositePlaygrounds />
        <IssuesShowcase />
        <BoardShowcase />
        <GanttShowcase />
        <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loadingWikiDemos")}</p>}>
          <WikiShowcase />
        </Suspense>
        <NotificationsHomeShowcase />
        <SharedUiShowcase />
        <SharedUiShowcase2 />
        <SharedUiExtensionsShowcase />
        <SettingsShowcase />
        <SystemShowcase />
        <AuthShowcase />
      </ShowcaseLayout>
    </ShowcaseGroupContext.Provider>
  );
}
