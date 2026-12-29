"use client";

import { ArrowLeft, FolderPlus, History, SquarePen } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { filterChatsByTitle, groupChatsByDate } from "@/lib/ai/group-chats";
import { ProjectChatFolderForm, ProjectChatFolderSection } from "./project-chat-folder";
import { ProjectChatHistoryRow } from "./project-chat-history-row";
import { type ProjectChatSummary, useProjectChat } from "./project-chat-provider";

/** Not under `project-chat:`, which the provider clears. Folders are workspace-wide, so this is too. */
const closedKey = (workspaceSlug: string) => `ai-chat-folders:closed:${workspaceSlug}`;

/** Which folders this viewer has closed, remembered in the browser. */
function useClosedFolders(key: string) {
  const [closed, setClosed] = React.useState<string[]>(() => {
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
    } catch {
      return [];
    }
  });
  const toggle = (id: string) => {
    const next = closed.includes(id) ? closed.filter((item) => item !== id) : [...closed, id];
    setClosed(next);
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Storage blocked: the choice lasts until History closes.
    }
  };
  return { closed, toggle };
}

/** The person's saved chats (this project's, or all of the workspace's in full screen): pinned, then folders, then by date. */
export function ProjectChatHistory({ aside = false }: { /** A column beside the conversation, with no way "back". */ aside?: boolean }) {
  const t = useTranslations("projectChat");
  const { history, workspaceSlug, refreshHistory, showChat, newChat } = useProjectChat();
  const [query, setQuery] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { closed, toggle } = useClosedFolders(closedKey(workspaceSlug));
  const backRef = React.useRef<HTMLButtonElement>(null);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const searching = query.trim() !== "";
  const matches = filterChatsByTitle(history.chats, query);
  const pinned = matches.filter((item) => item.pinnedAt);
  const unpinned = matches.filter((item) => !item.pinnedAt);
  const folderIds = new Set(history.folders.map((folder) => folder.id));
  const folders = history.folders
    .map((folder) => ({ folder, chats: unpinned.filter((item) => item.folderId === folder.id) }))
    // A search shows only the folders that have a match.
    .filter((entry) => !searching || entry.chats.length > 0);
  const dated = groupChatsByDate(
    unpinned.filter((item) => !item.folderId || !folderIds.has(item.folderId)),
    new Date(),
    timeZone,
  );

  const renderChat = (item: ProjectChatSummary) => (
    <ProjectChatHistoryRow
      key={item.id}
      item={item}
      // The focused row is gone; keep keyboard users inside the list.
      onDeleted={() => backRef.current?.focus()}
      onError={setError}
    />
  );

  const renderGroup = (key: "pinned" | "today" | "yesterday" | "lastWeek" | "older", chats: ProjectChatSummary[]) => (
    <section key={key} aria-label={t(`groups.${key}`)}>
      <h3 className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t(`groups.${key}`)}</h3>
      <ul className="flex flex-col gap-0.5">{chats.map(renderChat)}</ul>
    </section>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {aside ? (
        <div className="shrink-0 px-3 pt-3 sm:px-4">
          <Button ref={backRef} type="button" variant="secondary" className="w-full justify-start" onClick={newChat}>
            <SquarePen className="size-4" aria-hidden="true" /> {t("newChat")}
          </Button>
        </div>
      ) : null}
      {history.status !== "error" && history.chats.length > 0 ? (
        <div className="shrink-0 px-3 pt-2 sm:px-4">
          <Input
            type="search"
            aria-label={t("searchChats")}
            placeholder={t("searchChats")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // The panel reads this so Escape clears the search before it closes the panel.
            data-picker-open={query ? true : undefined}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) setQuery("");
            }}
          />
        </div>
      ) : null}
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
        {aside ? (
          <History className="size-4 text-muted-foreground" aria-hidden="true" />
        ) : (
          <Button
            ref={backRef}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("backToChat")}
            title={t("backToChat")}
            onClick={showChat}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Button>
        )}
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{t("history")}</h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("newFolder")}
          title={t("newFolder")}
          disabled={history.status !== "ready"}
          onClick={() => setCreating(true)}
        >
          <FolderPlus className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 sm:px-4">
        {error ? (
          <p role="alert" className="py-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}
        {creating ? (
          <div className="pb-2">
            <ProjectChatFolderForm folder={null} onDone={() => setCreating(false)} />
          </div>
        ) : null}
        {history.status === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-2 py-3">
            <p className="text-sm">{t("historyError")}</p>
            <Button type="button" variant="secondary" size="sm" onClick={refreshHistory}>
              {t("retry")}
            </Button>
          </div>
        ) : history.status === "loading" && history.chats.length === 0 ? (
          <div aria-busy="true" className="flex flex-col gap-2 py-1">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : history.chats.length === 0 && history.folders.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">{t("historyEmpty")}</p>
        ) : (
          <div className="flex flex-col gap-3">
            {pinned.length > 0 ? renderGroup("pinned", pinned) : null}
            {folders.length > 0 ? (
              <div className="flex flex-col gap-1">
                {folders.map(({ folder, chats }) => (
                  <ProjectChatFolderSection
                    key={folder.id}
                    folder={folder}
                    count={chats.length}
                    open={searching || !closed.includes(folder.id)}
                    onToggle={() => toggle(folder.id)}
                  >
                    {chats.map(renderChat)}
                  </ProjectChatFolderSection>
                ))}
              </div>
            ) : null}
            {dated.map((group) => renderGroup(group.key, group.chats))}
            {searching && matches.length === 0 ? <p className="py-3 text-sm text-muted-foreground">{t("searchEmpty")}</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}
