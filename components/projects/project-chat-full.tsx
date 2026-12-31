"use client";

import { ArrowLeft, PanelLeftOpen, SquarePen } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { type ChatWorkspace, chatSampleTicketAction, chatWorkspaceAction } from "@/app/actions/project-chat";
import { ShellFullScreen } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ChatFullSkeleton } from "./chat-full-skeleton";
import { ProjectChat } from "./project-chat";
import { ProjectChatActions } from "./project-chat-actions";
import { ProjectChatHistory } from "./project-chat-history";
import { ProjectChatProvider, useProjectChat } from "./project-chat-provider";
import { ProjectChatStoreContext } from "./project-chat-store";
import { ChatPageSubjectContext } from "./project-chat-subject";
import { ProjectChatTitle } from "./project-chat-title";
import { useWideScreen } from "./use-wide-screen";

/** The picker's value for "No project"; a project key cannot be lower case. */
const NONE = "none";
const COLLAPSED_KEY = "ai-chat-sidebar:collapsed";

type FullProps = {
  workspaceSlug: string;
  /** The project to start in, null for none. Left out, the last one picked here. */
  initialProjectKey?: string | null;
  /** Set when opened over a page; the `/chat` address has nothing to go back to. */
  onBack?: () => void;
};

/**
 * The chat over the whole content area: the rail and top bar stay, the sidebar and page are hidden.
 * Not a modal, so the navigation around it stays usable.
 */
export function ProjectChatFull(props: FullProps) {
  return (
    <ShellFullScreen>
      <WorkspaceChat {...props} />
    </ShellFullScreen>
  );
}

/** The `/w/[ws]/chat` address: the same view as a page of its own. */
export function ProjectChatFullRoute(props: Omit<FullProps, "onBack">) {
  return <ProjectChatFull {...props} />;
}

/** A conversation to show once the chat has moved to its project. A null id is a new one. */
type Request = { projectKey: string | null; chatId: string | null };

function WorkspaceChat({ workspaceSlug, initialProjectKey, onBack }: FullProps) {
  const t = useTranslations("projectChat");
  const locale = useLocale() === "ja" ? "ja" : "en";
  const lastPicked = React.useContext(ProjectChatStoreContext)?.fullProjectRef;
  const [info, setInfo] = React.useState<ChatWorkspace | "error" | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const [picked, setPicked] = React.useState(initialProjectKey === undefined ? (lastPicked?.current ?? null) : initialProjectKey);
  const [request, setRequest] = React.useState<Request | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger
  React.useEffect(() => {
    let cancelled = false;
    void chatWorkspaceAction({ ws: workspaceSlug })
      .then((result) => {
        if (!cancelled) setInfo(result.ok ? result.data : "error");
      })
      .catch(() => {
        if (!cancelled) setInfo("error");
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceSlug, attempt]);

  const switchTo = React.useCallback(
    (projectKey: string | null, chatId: string | null) => {
      if (lastPicked) lastPicked.current = projectKey;
      setPicked(projectKey);
      setRequest({ projectKey, chatId });
    },
    [lastPicked],
  );
  const allProjects = React.useMemo(() => ({ openElsewhere: switchTo }), [switchTo]);
  const done = React.useCallback(() => setRequest(null), []);

  if (info === null) return <ChatFullSkeleton label={t("loading")} />;
  if (info === "error") {
    return (
      <div role="alert" className="flex min-w-0 flex-1 flex-col items-start gap-2 bg-card p-5">
        <p className="text-sm">{t("loadError")}</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            setInfo(null);
            setAttempt((count) => count + 1);
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }

  // A project the person cannot use falls back to none.
  const project = info.projects.find((item) => item.key === picked) ?? null;
  const projectKey = project?.key ?? null;
  // Not keyed by project: the history column and its search stay put across a switch.
  return (
    <ProjectChatProvider
      workspaceId={info.workspaceId}
      workspaceSlug={workspaceSlug}
      projectKey={projectKey}
      projectId={project?.id ?? null}
      locale={locale}
      user={info.user}
      assistantName={project?.assistantName}
      pdfUploads={info.pdfUploads}
      imageUploads={info.imageUploads}
      allProjects={allProjects}
    >
      {/* Before the view, so its effect runs ahead of the view opening the most recent chat. */}
      <SwitchRequest request={request} onDone={done} />
      <FullChat
        projects={info.projects}
        // The ticket or page underneath belongs to the project the view was opened from.
        onItsProject={projectKey === (initialProjectKey ?? null)}
        onPick={(key) => switchTo(key, null)}
        onBack={onBack}
      />
    </ProjectChatProvider>
  );
}

function SwitchRequest({ request, onDone }: { request: Request | null; onDone: () => void }) {
  const { projectKey, openChat, newChat } = useProjectChat();
  React.useEffect(() => {
    if (!request || request.projectKey !== projectKey) return;
    if (request.chatId) openChat(request.chatId);
    else newChat();
    onDone();
  }, [request, projectKey, openChat, newChat, onDone]);
  return null;
}

type ViewProps = {
  projects: ChatWorkspace["projects"];
  onItsProject: boolean;
  onPick: (projectKey: string | null) => void;
  onBack?: () => void;
};

function FullChat({ projects, onItsProject, onPick, onBack }: ViewProps) {
  const t = useTranslations("projectChat");
  const wide = useWideScreen();
  const pageSubject = React.useContext(ChatPageSubjectContext);
  const { finishedCount, refreshHistory, newChat, workspaceSlug, projectKey, assistantName } = useProjectChat();
  const [collapsed, setCollapsed] = React.useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const collapse = (next: boolean) => {
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Storage blocked: the choice lasts until the chat closes.
    }
  };
  const choices = projects.filter((item) => !item.archived || item.key === projectKey);
  const project = choices.find((item) => item.key === projectKey);
  const title = assistantName ?? t("generalTitle");
  const root = React.useRef<HTMLElement>(null);
  const [sample, setSample] = React.useState<{ projectKey: string; ticket: string | null } | null>(null);

  React.useEffect(() => root.current?.focus(), []);

  // A finished reply may have saved a new chat or moved one to the top.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `finishedCount` is the trigger
  React.useEffect(() => {
    if (wide) refreshHistory();
  }, [wide, finishedCount, refreshHistory]);

  // For the "Summarize ..." suggestion. A failure keeps the generic one.
  React.useEffect(() => {
    if (!projectKey) return;
    let cancelled = false;
    void chatSampleTicketAction({ ws: workspaceSlug, projectKey })
      .then((result) => {
        if (!cancelled && result.ok) setSample({ projectKey, ticket: result.data });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [workspaceSlug, projectKey]);

  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label={title}
      onKeyDown={(event) => {
        // Menus, inline fields and the @ picker claim Escape first.
        const target = event.target as HTMLElement;
        if (event.key === "Escape" && !event.defaultPrevented && !target.dataset.pickerOpen) onBack?.();
      }}
      className="flex min-h-0 min-w-0 flex-1 bg-card outline-none"
    >
      {!wide ? null : collapsed ? (
        <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-border bg-sidebar pt-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("expandSidebar")}
            title={t("expandSidebar")}
            onClick={() => collapse(false)}
          >
            <PanelLeftOpen className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("newChat")} title={t("newChat")} onClick={newChat}>
            <SquarePen className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <div className="w-[280px] shrink-0 border-r border-border bg-sidebar">
          <ProjectChatHistory aside projects={choices} onPickProject={onPick} onCollapse={() => collapse(true)} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          {onBack ? (
            <Button type="button" variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft className="size-4" aria-hidden="true" /> {t("back")}
            </Button>
          ) : null}
          <ProjectChatTitle heading="h1" />
          <div className="flex shrink-0 items-center gap-1">
            <Select value={projectKey ?? NONE} onValueChange={(value) => onPick(value === NONE ? null : value)}>
              <SelectTrigger aria-label={t("projectPicker")} title={project?.name} className="h-7 w-auto gap-1">
                <SelectValue>{projectKey ?? t("noProject")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("noProject")}</SelectItem>
                {choices.map((item) => (
                  <SelectItem key={item.id} value={item.key}>
                    {item.key} {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ProjectChatActions historyInView={wide} />
          </div>
        </div>
        <div className="min-h-0 w-full flex-1">
          <ChatPageSubjectContext.Provider value={onItsProject ? pageSubject : null}>
            <ProjectChat sampleTicketKey={sample && sample.projectKey === projectKey ? sample.ticket : null} historyInView={wide} roomy />
          </ChatPageSubjectContext.Provider>
        </div>
      </div>
    </section>
  );
}
