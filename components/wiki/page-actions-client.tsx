"use client";

import {
  Archive,
  BadgeCheck,
  Copy,
  Download,
  History,
  Link2,
  Link as LinkIcon,
  ListTodo,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  Pencil,
  Printer,
  RotateCcw,
  ShieldOff,
  Star,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { toggleStarAction } from "@/app/actions/projects";
import {
  archivePageAction,
  clearPageVerificationAction,
  duplicatePageAction,
  movePageAction,
  moveTargetsAction,
  restorePageAction,
  setPageOwnerAction,
  setPagePermissionsAction,
  togglePageWatchAction,
  verifyPageAction,
} from "@/app/actions/wiki-pages";
import { DayPlanMenuItems } from "@/components/day-plan/day-plan-menu-items";
import { WatchButton } from "@/components/tickets/watch-button";
import { useAddToTodo } from "@/components/todos/use-add-to-todo";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClearVerificationDialog } from "@/components/wiki/clear-verification-dialog";
import { RenamePageDialog } from "@/components/wiki/rename-page-dialog";
import { cn } from "@/lib/utils";
import type { PagePermissionView } from "@/lib/wiki/types";

type PageActionsClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  pageId: string;
  archived: boolean;
  canEdit: boolean;
  canManage: boolean;
  /** Current page title, for the rename dialog. */
  title: string;
  /** Ownership + verification (C1). */
  ownerId: string | null;
  isVerified: boolean;
  canClearVerification: boolean;
  /** Page watch subscription (C3/F9). */
  watching: boolean;
  watchCount: number;
  /** Starred pages (Phase 3). */
  starred: boolean;
  inheritSpaceAccess: boolean;
  pagePermissions: PagePermissionView[];
  members: { id: string; name: string; email: string }[];
  /** Wide reading layout toggle; owned here so every header action shares one size rule. */
  fullWidth: boolean;
  onToggleFullWidth: () => void;
};

/** One size rule for the whole cluster: 28px on desktop, 32px on phones (the touch minimum for these controls). */
const ACTION_ICON = "max-md:size-8";
const ACTION_LABELED = "max-md:h-8";

export function PageActionsClient({
  workspaceSlug,
  workspaceId,
  spaceKey,
  spaceName,
  pageId,
  archived,
  canEdit,
  canManage,
  title,
  ownerId,
  isVerified,
  canClearVerification,
  watching: initialWatching,
  watchCount: initialWatchCount,
  starred: initialStarred,
  inheritSpaceAccess,
  pagePermissions,
  members,
  fullWidth,
  onToggleFullWidth,
}: PageActionsClientProps) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const ts = useTranslations("wikiSpace");
  const terr = useTranslations("errors");
  const tc = useTranslations("common");
  const tt = useTranslations("todos");
  const { addToTodo, adding } = useAddToTodo(workspaceId);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [renameOpen, setRenameOpen] = React.useState(false);
  const [restrictOpen, setRestrictOpen] = React.useState(false);
  const [inherit, setInherit] = React.useState(inheritSpaceAccess);
  const [grants, setGrants] = React.useState<Record<string, "none" | "view" | "edit">>({});
  const [savingRestrictions, setSavingRestrictions] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [ownerOpen, setOwnerOpen] = React.useState(false);
  const [ownerDraft, setOwnerDraft] = React.useState("none");
  const [verifyOpen, setVerifyOpen] = React.useState(false);
  const [reviewDueOn, setReviewDueOn] = React.useState("");
  const [savingOwner, setSavingOwner] = React.useState(false);
  const [actionBusy, setActionBusy] = React.useState(false);
  const [clearOpen, setClearOpen] = React.useState(false);
  const [watchBusy, setWatchBusy] = React.useState(false);
  const [watching, setWatching] = React.useState(initialWatching);
  const [watchCount, setWatchCount] = React.useState(initialWatchCount);
  const [starred, setStarred] = React.useState(initialStarred);
  const [starBusy, setStarBusy] = React.useState(false);
  const [targetParent, setTargetParent] = React.useState("none");
  // Candidate parents load when the dialog opens: the page route no longer ships the whole tree for it.
  const [parents, setParents] = React.useState<{ id: string; title: string }[] | null>(null);
  const [moving, setMoving] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  const openMove = () => {
    setMoveOpen(true);
    if (parents) return;
    void moveTargetsAction({ workspaceId, spaceKey, pageId }).then((result) => {
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        setMoveOpen(false);
        return;
      }
      setParents(result.data);
    });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${base}/${pageId}`);
      toast.success(tc("copied"));
    } catch {
      toast.error(tc("copyFailed"));
    }
  };

  const toggleStar = async () => {
    if (starBusy) return;
    setStarBusy(true);
    try {
      const result = await toggleStarAction({ workspaceId, targetType: "page", targetId: pageId });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setStarred(result.data.starred);
      toast.success(result.data.starred ? t("pageStarred") : t("pageUnstarred"));
    } finally {
      setStarBusy(false);
    }
  };

  const movePage = async () => {
    setMoving(true);
    const result = await movePageAction({
      workspaceId,
      spaceKey,
      pageId,
      parentId: targetParent === "none" ? null : targetParent,
      beforeId: null,
    });
    setMoving(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    setMoveOpen(false);
    toast.success(ts("pageMoved"));
    router.refresh();
  };

  const openRestrictions = () => {
    setInherit(inheritSpaceAccess);
    const initial: Record<string, "none" | "view" | "edit"> = {};
    for (const grant of pagePermissions) initial[grant.userId] = grant.access;
    setGrants(initial);
    setRestrictOpen(true);
  };

  const saveRestrictions = async () => {
    setSavingRestrictions(true);
    const result = await setPagePermissionsAction({
      workspaceId,
      spaceKey,
      pageId,
      inheritSpaceAccess: inherit,
      grants: inherit
        ? []
        : members
            .filter((member) => grants[member.id] && grants[member.id] !== "none")
            .map((member) => ({ userId: member.id, access: grants[member.id] as "view" | "edit" })),
    });
    setSavingRestrictions(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    toast.success(t("restrictionsSaved"));
    setRestrictOpen(false);
    router.refresh();
  };

  const duplicatePage = async () => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const result = await duplicatePageAction({ workspaceId, spaceKey, pageId });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      toast.success(t("pageDuplicated", { title: result.data.title }));
      router.push(`${base}/${result.data.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const saveOwner = async () => {
    setSavingOwner(true);
    const result = await setPageOwnerAction({
      workspaceId,
      spaceKey,
      pageId,
      ownerId: ownerDraft === "none" ? null : ownerDraft,
    });
    setSavingOwner(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    toast.success(t("ownerSaved"));
    setOwnerOpen(false);
    router.refresh();
  };

  const markVerified = async (due?: string | null) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const result = await verifyPageAction({ workspaceId, spaceKey, pageId, reviewDueOn: due });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      toast.success(t("pageVerified"));
      setVerifyOpen(false);
      router.refresh();
    } finally {
      setActionBusy(false);
    }
  };

  const clearVerification = async () => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const result = await clearPageVerificationAction({ workspaceId, spaceKey, pageId });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setClearOpen(false);
      toast.success(t("verificationCleared"));
      router.refresh();
    } finally {
      setActionBusy(false);
    }
  };

  const archiveOrRestore = async () => {
    setArchiving(true);
    const result = archived
      ? await restorePageAction({ workspaceId, spaceKey, pageId })
      : await archivePageAction({ workspaceId, spaceKey, pageId });
    setArchiving(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    setArchiveOpen(false);
    toast.success(archived ? t("pageRestored") : t("pageArchived"));
    router.refresh();
  };

  return (
    <>
      {/* Full width only changes the layout from `md` up, so phones do not carry the button. */}
      <Button
        type="button"
        variant="secondary"
        size="icon-sm"
        className={cn(ACTION_ICON, "max-md:hidden")}
        aria-label={t("fullWidth")}
        aria-pressed={fullWidth}
        onClick={onToggleFullWidth}
      >
        {fullWidth ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
      </Button>
      {canEdit && !archived ? (
        <Button asChild size="sm" className={ACTION_LABELED}>
          <Link href={`${base}/${pageId}/edit`}>
            <Pencil className="size-4" /> {t("edit")}
          </Link>
        </Button>
      ) : null}
      <WatchButton
        target="page"
        size="sm"
        compact
        className={ACTION_LABELED}
        watching={watching}
        count={watchCount}
        disabled={watchBusy}
        onToggle={() => {
          if (watchBusy) return;
          const previousWatching = watching;
          const previousCount = watchCount;
          const next = !watching;
          setWatchBusy(true);
          setWatching(next);
          void togglePageWatchAction({ workspaceId, spaceKey, pageId })
            .then((result) => {
              if (!result.ok) {
                setWatching(previousWatching);
                setWatchCount(previousCount);
                toast.error(result.error.message);
                return;
              }
              setWatching(result.data.watching);
              setWatchCount(result.data.count);
              toast.success(result.data.watching ? t("watchingPage") : t("stoppedWatchingPage"));
            })
            .finally(() => setWatchBusy(false));
        }}
      />
      <Button
        variant="secondary"
        size="icon-sm"
        className={ACTION_ICON}
        aria-label={starred ? t("unstarPage") : t("starPage")}
        aria-pressed={starred}
        disabled={starBusy}
        onClick={() => void toggleStar()}
      >
        <Star className={starred ? "size-4 fill-current text-primary" : "size-4"} />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size="icon-sm" className={ACTION_ICON} aria-label={t("morePageActions")}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() =>
              document.getElementById("comments")?.scrollIntoView({
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                block: "start",
              })
            }
          >
            <MessageSquare className="size-4" /> {t("comment")}
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`${base}/${pageId}/history`}>
              <History className="size-4" /> {t("history")}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={`${base}/${pageId}/print`} target="_blank" rel="noopener">
              <Printer className="size-4" /> {t("printPage")}
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void copyLink()}>
            <LinkIcon className="size-4" /> {t("copyPageLink")}
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={`${base}/${pageId}/export`} download>
              <Download className="size-4" /> {t("downloadMarkdown")}
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={adding} onSelect={() => void addToTodo("page", pageId)}>
            <ListTodo className="size-4" /> {tt("addToTodo")}
          </DropdownMenuItem>
          <DayPlanMenuItems workspaceId={workspaceId} sourceType="page" sourceId={pageId} />
          <DropdownMenuSeparator />
          {canEdit ? (
            <DropdownMenuItem onSelect={openMove}>
              <Link2 className="size-4" /> {t("movePageEllipsis")}
            </DropdownMenuItem>
          ) : null}
          {canEdit ? (
            <DropdownMenuItem onSelect={() => setRenameOpen(true)}>
              <Pencil className="size-4" /> {t("renamePage")}
            </DropdownMenuItem>
          ) : null}
          {canEdit && !archived ? (
            <DropdownMenuItem disabled={actionBusy} onSelect={() => void duplicatePage()}>
              <Copy className="size-4" /> {t("duplicatePage")}
            </DropdownMenuItem>
          ) : null}
          {canManage ? (
            <DropdownMenuItem onSelect={openRestrictions}>
              <Lock className="size-4" /> {t("restrictAccess")}
            </DropdownMenuItem>
          ) : null}
          {canEdit ? (
            <DropdownMenuItem
              onSelect={() => {
                setOwnerDraft(ownerId ?? "none");
                setOwnerOpen(true);
              }}
            >
              <UserRound className="size-4" /> {t("setPageOwner")}
            </DropdownMenuItem>
          ) : null}
          {canEdit && !archived ? (
            <DropdownMenuItem disabled={actionBusy} onSelect={() => void markVerified()}>
              <BadgeCheck className="size-4" /> {t("markVerified")}
            </DropdownMenuItem>
          ) : null}
          {canEdit && !archived ? (
            <DropdownMenuItem
              disabled={actionBusy}
              onSelect={() => {
                setReviewDueOn("");
                setVerifyOpen(true);
              }}
            >
              <BadgeCheck className="size-4" /> {t("markVerifiedWithDueDate")}
            </DropdownMenuItem>
          ) : null}
          {isVerified && canClearVerification ? (
            <DropdownMenuItem disabled={actionBusy} onSelect={() => setClearOpen(true)}>
              <ShieldOff className="size-4" /> {t("clearVerification")}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          {canEdit ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setArchiveOpen(true)}>
              {archived ? <RotateCcw className="size-4" /> : <Archive className="size-4" />}
              {archived ? t("restorePage") : t("archivePage")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={verifyOpen} onOpenChange={setVerifyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("markVerified")}</DialogTitle>
            <DialogDescription>{t("reviewDueHint")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="review-due-date">{t("reviewDueDate")}</Label>
            <Input id="review-due-date" type="date" value={reviewDueOn} onChange={(event) => setReviewDueOn(event.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setVerifyOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button disabled={actionBusy} onClick={() => void markVerified(reviewDueOn || null)}>
              {t("markVerified")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={moveOpen}
        onOpenChange={(open) => {
          if (!open && moving) return;
          setMoveOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("movePage")}</DialogTitle>
            <DialogDescription>{t("chooseParentWithin", { space: spaceName })}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">{t("parent")}</span>
            <Select value={targetParent} disabled={moving || parents === null} onValueChange={setTargetParent}>
              <SelectTrigger aria-label={t("targetParentPage")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("noParentTopLevel")}</SelectItem>
                {(parents ?? []).map((parent) => (
                  <SelectItem key={parent.id} value={parent.id}>
                    {parent.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="secondary" disabled={moving} onClick={() => setMoveOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={moving} aria-busy={moving || undefined} onClick={() => void movePage()}>
              {t("movePage")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={restrictOpen}
        onOpenChange={(open) => {
          if (!open && savingRestrictions) return;
          setRestrictOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("restrictAccess")}</DialogTitle>
            <DialogDescription>{t("restrictDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="restrict-inherit"
              disabled={savingRestrictions}
              checked={inherit}
              onCheckedChange={(checked) => setInherit(checked === true)}
            />
            <label htmlFor="restrict-inherit">{t("inheritSpaceAccess")}</label>
          </div>
          {!inherit ? (
            <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
              {members.map((member) => (
                <div key={member.id} className="flex h-10 items-center gap-2 px-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{member.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{member.email}</div>
                  </div>
                  <Select
                    value={grants[member.id] ?? "none"}
                    disabled={savingRestrictions}
                    onValueChange={(value) => setGrants((prev) => ({ ...prev, [member.id]: value as "none" | "view" | "edit" }))}
                  >
                    <SelectTrigger className="w-32" aria-label={t("accessFor", { name: member.name })}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("accessNone")}</SelectItem>
                      <SelectItem value="view">{t("accessView")}</SelectItem>
                      <SelectItem value="edit">{t("accessEdit")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" disabled={savingRestrictions} onClick={() => setRestrictOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={savingRestrictions} aria-busy={savingRestrictions || undefined} onClick={() => void saveRestrictions()}>
              {t("saveRestrictions")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={ownerOpen}
        onOpenChange={(open) => {
          if (!open && savingOwner) return;
          setOwnerOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("setPageOwner")}</DialogTitle>
            <DialogDescription>{t("setPageOwnerDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">{t("pageOwner")}</span>
            <Select value={ownerDraft} disabled={savingOwner} onValueChange={setOwnerDraft}>
              <SelectTrigger aria-label={t("pageOwner")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("noOwner")}</SelectItem>
                {members.map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="secondary" disabled={savingOwner} onClick={() => setOwnerOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={savingOwner} aria-busy={savingOwner || undefined} onClick={() => void saveOwner()}>
              {t("saveOwner")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={archiveOpen}
        onOpenChange={(open) => {
          if (!open && archiving) return;
          setArchiveOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{archived ? t("restoreTitle") : t("archiveTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{archived ? t("restoreBody") : t("archiveBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={archiving}
              aria-busy={archiving || undefined}
              onClick={(event) => {
                event.preventDefault();
                void archiveOrRestore();
              }}
            >
              {archived ? t("restore") : t("archive")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ClearVerificationDialog open={clearOpen} onOpenChange={setClearOpen} busy={actionBusy} onConfirm={() => void clearVerification()} />

      <RenamePageDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        workspaceId={workspaceId}
        spaceKey={spaceKey}
        pageId={pageId}
        initialTitle={title}
      />
    </>
  );
}
