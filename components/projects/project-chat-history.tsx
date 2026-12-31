"use client";

import { ArrowLeft, FolderPlus, PanelLeftClose, SquarePen } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import type { ChatWorkspace } from "@/app/actions/project-chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { filterChatsByTitle } from "@/lib/ai/group-chats";
import { ProjectChatFolderForm, ProjectChatFolderSection } from "./project-chat-folder";
import { ProjectChatHistoryRow } from "./project-chat-history-row";
import { type ProjectChatSummary, useProjectChat } from "./project-chat-provider";

/** How many recent chats are listed before "Show all". */
const RECENT_LIMIT = 20;
const SECTION_TITLE = "px-2 pb-1 text-xs font-medium text-muted-foreground";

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

type Props = {
  /** A column beside the conversation, with no way "back". */
  aside?: boolean;
  projects?: ChatWorkspace["projects"];
  onPickProject?: (projectKey: string | null) => void;
  onCollapse?: () => void;
};

/** The person's saved chats (this project's, or all of the workspace's in full screen): pinned, folders, then recent. */
export function ProjectChatHistory({ aside = false, projects, onPickProject, onCollapse }: Props) {
  const t = useTranslations("projectChat");
  const { history, workspaceSlug, projectKey, refreshHistory, showChat, newChat } = useProjectChat();
  const [showAll, setShowAll] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { closed, toggle } = useClosedFolders(closedKey(workspaceSlug));
  const backRef = React.useRef<HTMLButtonElement>(null);

  const searching = query.trim() !== "";
  const matches = filterChatsByTitle(history.chats, query);
  const pinned = matches.filter((item) => item.pinnedAt);
  const unpinned = matches.filter((item) => !item.pinnedAt);
  const folderIds = new Set(history.folders.map((folder) => folder.id));
  const folders = history.folders
    .map((folder) => ({ folder, chats: unpinned.filter((item) => item.folderId === folder.id) }))
    // A search shows only the folders that have a match.
    .filter((entry) => !searching || entry.chats.length > 0);
  // The server lists the newest first.
  const recent = unpinned.filter((item) => !item.folderId || !folderIds.has(item.folderId));
  const shown = searching || showAll ? recent : recent.slice(0, RECENT_LIMIT);

  const renderChat = (item: ProjectChatSummary) => (
    <ProjectChatHistoryRow
      key={item.id}
      item={item}
      // The focused row is gone; keep keyboard users inside the list.
      onDeleted={() => backRef.current?.focus()}
      onError={setError}
    />
  );

  const renderGroup = (key: "groups.pinned" | "recents", chats: ProjectChatSummary[]) => (
    <section aria-label={t(key)}>
      <h3 className={SECTION_TITLE}>{t(key)}</h3>
      <ul className="flex flex-col gap-0.5">{chats.map(renderChat)}</ul>
    </section>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {aside ? (
        <div className="flex shrink-0 items-center gap-1 px-3 pt-2">
          <Button ref={backRef} type="button" variant="ghost" size="sm" className="flex-1 justify-start" onClick={newChat}>
            <SquarePen className="size-4" aria-hidden="true" /> {t("newChat")}
          </Button>
          {onCollapse ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("collapseSidebar")}
              title={t("collapseSidebar")}
              onClick={onCollapse}
            >
              <PanelLeftClose className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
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
      {aside ? null : (
        <div className="flex shrink-0 items-center px-3 py-1 sm:px-4">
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
        </div>
      )}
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
        ) : (
          <div className="flex flex-col gap-4">
            {pinned.length > 0 ? renderGroup("groups.pinned", pinned) : null}
            <section aria-label={t("folders")}>
              <div className="flex items-center justify-between">
                <h3 className={SECTION_TITLE}>{t("folders")}</h3>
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
            </section>
            {projects && onPickProject && !searching ? (
              <section aria-label={t("projects")}>
                <h3 className={SECTION_TITLE}>{t("projects")}</h3>
                <ul className="flex flex-col gap-0.5">
                  {[{ id: "none", key: null, name: t("noProject") }, ...projects].map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={item.key === projectKey ? "true" : undefined}
                        className="block w-full truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent aria-[current=true]:bg-primary-subtle"
                        onClick={() => onPickProject(item.key)}
                      >
                        {item.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {history.chats.length === 0 ? <p className="px-2 text-sm text-muted-foreground">{t("historyEmpty")}</p> : null}
            {shown.length > 0 ? renderGroup("recents", shown) : null}
            {shown.length < recent.length ? (
              <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setShowAll(true)}>
                {t("showAll")}
              </Button>
            ) : null}
            {searching && matches.length === 0 ? <p className="py-3 text-sm text-muted-foreground">{t("searchEmpty")}</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}
