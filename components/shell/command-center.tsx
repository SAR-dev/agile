"use client";

import { CalendarDays, CircleDot, FileText, Zap } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { paletteSearchAction } from "@/app/actions/search";
import { ProjectIcon } from "@/components/projects/project-icon";

// Lazy: the 492-line dialog (with pickers + editor) should not ride in
// the shell chunk of every workspace page; it is fetched on first open.
const CreateIssueDialog = dynamic(() => import("@/components/issues/create-issue-dialog").then((module) => module.CreateIssueDialog), {
  ssr: false,
});

import { ShortcutsDialog } from "@/components/system/shortcuts-dialog";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { isInDialog, isTypingTarget } from "@/lib/client/is-typing-target";
import type { PaletteData } from "@/lib/search/service";
import { goChordForKey, onOpenCreate, onOpenPalette, requestEdit } from "@/lib/shortcuts";

type Props = {
  ws: string;
};

type PaletteAction = { id: string; label: string; hint?: string; run: () => void };

const DEBOUNCE_MS = 150;
const CHORD_TIMEOUT_MS = 1200;

/**
 * Workspace command center: the ⌘K palette (FTS over issues and pages plus
 * jump actions), the global create-issue dialog, and the global shortcuts
 * (⌘K, /, C, G-chords, E, with `?` listing them).
 */
export function CommandCenter({ ws }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("shell");
  const tn = useTranslations("nav");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const base = `/w/${ws}`;
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [data, setData] = React.useState<PaletteData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const navigatingRef = React.useRef(false);
  const dataRef = React.useRef<PaletteData | null>(null);
  const requestSeq = React.useRef(0);

  // Resolves to null on success or the failure message to show the user.
  const load = React.useCallback(
    async (q: string): Promise<string | null> => {
      // Slug-less shells (admin/account) have no workspace to search or create in.
      if (!ws) return terr("unexpected");
      const seq = ++requestSeq.current;
      setLoadError(null);
      setLoading(true);
      try {
        const result = await paletteSearchAction({ ws, q });
        if (seq !== requestSeq.current) return null; // a newer query superseded this one
        if (!result.ok) {
          setLoadError(result.error.message);
          return result.error.message;
        }
        dataRef.current = result.data;
        setData(result.data);
        return null;
      } catch {
        if (seq !== requestSeq.current) return null;
        const message = terr("unexpected");
        setLoadError(message);
        return message;
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [ws, terr],
  );

  // Debounced search while the palette is open; clear the query when it closes.
  React.useEffect(() => {
    if (!paletteOpen) {
      setQuery("");
      return;
    }
    const timer = window.setTimeout(() => void load(query.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [paletteOpen, query, load]);

  // The create dialog needs workspaceId/projects/people before it can render.
  React.useEffect(() => {
    if (createOpen && data === null) {
      void load("").then((error) => {
        if (error) {
          setCreateOpen(false);
          toast.error(error);
        } else if (dataRef.current === null) {
          // Superseded by a newer load that also produced no data: never
          // leave the invisible, data-less dialog open.
          setCreateOpen(false);
        }
      });
    }
  }, [createOpen, data, load]);

  // Top-bar search and + Create buttons open us through shared events.
  React.useEffect(() => {
    const offPalette = onOpenPalette(() => {
      if (ws) setPaletteOpen(true);
    });
    const offCreate = onOpenCreate(() => {
      if (ws) setCreateOpen(true);
    });
    return () => {
      offPalette();
      offCreate();
    };
  }, [ws]);

  const projectFromPath = React.useCallback(() => /^\/w\/[^/]+\/p\/([^/]+)/.exec(pathname ?? "")?.[1] ?? null, [pathname]);

  const goProject = React.useCallback(
    async (suffix: string) => {
      if (navigatingRef.current) return;
      navigatingRef.current = true;
      try {
        const current = projectFromPath();
        if (current) {
          router.push(suffix ? `${base}/p/${current}/${suffix}` : `${base}/p/${current}`);
          return;
        }
        let key = data?.firstProjectKey ?? null;
        if (!key) {
          const result = await paletteSearchAction({ ws, q: "" });
          if (!result.ok) {
            toast.error(result.error.message);
            return;
          }
          key = result.data.firstProjectKey;
        }
        if (key) router.push(suffix ? `${base}/p/${key}/${suffix}` : `${base}/p/${key}`);
        else router.push(`${base}/projects`);
      } catch {
        toast.error(terr("unexpected"));
      } finally {
        navigatingRef.current = false;
      }
    },
    [base, data, projectFromPath, router, ws, terr],
  );

  // `E`: open the wiki page editor, or focus the issue description editor.
  const editRequest = React.useCallback(() => {
    const path = pathname ?? "";
    if (/\/wiki\/[^/]+\/[^/]+$/.test(path) && !path.endsWith("/edit") && !path.endsWith("/settings")) {
      router.push(`${path}/edit`);
      return;
    }
    if (/\/issues\/[^/]+$/.test(path)) requestEdit();
  }, [pathname, router]);

  React.useEffect(() => {
    let pendingG = false;
    let chordTimer: number | undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!ws) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(!paletteOpen);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || event.key === "Escape") return;
      if (isTypingTarget(event.target) || isInDialog(event.target)) return;

      if (pendingG) {
        pendingG = false;
        window.clearTimeout(chordTimer);
        const chord = goChordForKey(event.key);
        if (chord) {
          event.preventDefault();
          switch (chord) {
            case "overview":
              void goProject("");
              break;
            case "board":
              void goProject("board");
              break;
            case "issues":
              void goProject("issues");
              break;
            case "epics":
              void goProject("epics");
              break;
            case "sprints":
              void goProject("sprints");
              break;
            case "roadmap":
              void goProject("roadmap");
              break;
            case "wiki":
              router.push(`${base}/wiki`);
              break;
            case "home":
              router.push(base);
              break;
            case "dashboard":
              // The dashboard was folded into Home; G D stays as an alias.
              router.push(base);
              break;
            case "notifications":
              router.push(`${base}/notifications`);
              break;
          }
          return;
        }
        // Unknown second key: fall through so single-key shortcuts still work.
      }
      if (event.key === "g" || event.key === "G") {
        pendingG = true;
        chordTimer = window.setTimeout(() => {
          pendingG = false;
        }, CHORD_TIMEOUT_MS);
        return;
      }
      if (event.key === "/") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (event.key === "c" || event.key === "C") {
        event.preventDefault();
        setCreateOpen(true);
        return;
      }
      if (event.key === "e" || event.key === "E") {
        event.preventDefault();
        editRequest();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(chordTimer);
    };
  }, [base, editRequest, goProject, paletteOpen, router, ws]);

  const needle = query.trim().toLowerCase();
  const actions: PaletteAction[] = [
    {
      id: "new-issue",
      label: t("newIssue"),
      hint: "C",
      run: () => {
        setPaletteOpen(false);
        setCreateOpen(true);
      },
    },
    {
      id: "board",
      label: t("goToBoard"),
      hint: "G B",
      run: () => {
        setPaletteOpen(false);
        void goProject("board");
      },
    },
    {
      id: "backlog",
      label: t("goToBacklog"),
      run: () => {
        setPaletteOpen(false);
        void goProject("backlog");
      },
    },
    {
      id: "issues",
      label: t("goToIssues"),
      hint: "G I",
      run: () => {
        setPaletteOpen(false);
        void goProject("issues");
      },
    },
    {
      id: "epics",
      label: t("goToEpics"),
      hint: "G E",
      run: () => {
        setPaletteOpen(false);
        void goProject("epics");
      },
    },
    {
      id: "sprints",
      label: t("goToSprints"),
      hint: "G S",
      run: () => {
        setPaletteOpen(false);
        void goProject("sprints");
      },
    },
    {
      id: "roadmap",
      label: t("goToRoadmap"),
      hint: "G R",
      run: () => {
        setPaletteOpen(false);
        void goProject("roadmap");
      },
    },
    {
      id: "wiki",
      label: t("goToWiki"),
      hint: "G W",
      run: () => {
        setPaletteOpen(false);
        router.push(`${base}/wiki`);
      },
    },
    {
      id: "search",
      label: t("goToSearch"),
      hint: "/",
      run: () => {
        setPaletteOpen(false);
        router.push(`${base}/search`);
      },
    },
    {
      id: "dashboard",
      label: t("goToDashboard"),
      hint: "G D",
      run: () => {
        setPaletteOpen(false);
        router.push(`${base}/dashboard`);
      },
    },
    {
      id: "notifications",
      label: t("goToNotifications"),
      hint: "G N",
      run: () => {
        setPaletteOpen(false);
        router.push(`${base}/notifications`);
      },
    },
    {
      id: "projects",
      label: t("goToProjects"),
      run: () => {
        setPaletteOpen(false);
        router.push(`${base}/projects`);
      },
    },
    {
      id: "home",
      label: t("goToHome"),
      hint: "G H",
      run: () => {
        setPaletteOpen(false);
        router.push(base);
      },
    },
  ];
  const visibleActions = needle ? actions.filter((action) => action.label.toLowerCase().includes(needle)) : actions;

  return (
    <>
      <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen} commandProps={{ shouldFilter: false }}>
        <CommandInput aria-label={t("searchOrJump")} placeholder={t("searchOrJump")} value={query} onValueChange={setQuery} />
        <CommandList>
          {data === null && loadError !== null ? (
            <div className="flex flex-col items-center gap-2 py-6">
              <p role="alert" className="text-sm text-destructive">
                {loadError}
              </p>
              <Button type="button" variant="secondary" size="sm" disabled={loading} onClick={() => void load(query.trim())}>
                {tc("retry")}
              </Button>
            </div>
          ) : data === null ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("searching")}</p>
          ) : (
            <>
              {loadError !== null ? (
                <div className="flex items-center justify-between gap-2 px-2 py-2" aria-busy={loading || undefined}>
                  <p role="alert" className="text-sm text-destructive">
                    {loadError}
                  </p>
                  <Button type="button" variant="secondary" size="sm" disabled={loading} onClick={() => void load(query.trim())}>
                    {tc("retry")}
                  </Button>
                </div>
              ) : null}
              {data.issues.length > 0 ? (
                <CommandGroup heading={t("issues")}>
                  {data.issues.map((issue) => (
                    <CommandItem
                      key={`issue:${issue.id}`}
                      value={`issue:${issue.id}`}
                      onSelect={() => {
                        setPaletteOpen(false);
                        router.push(`${base}/issues/${issue.key}`);
                      }}
                    >
                      <CircleDot className="text-muted-foreground" aria-hidden="true" />
                      <span className="font-mono text-xs text-muted-foreground">{issue.key}</span>
                      <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {data.pages.length > 0 ? (
                <CommandGroup heading={t("pages")}>
                  {data.pages.map((page) => (
                    <CommandItem
                      key={`page:${page.id}`}
                      value={`page:${page.id}`}
                      onSelect={() => {
                        setPaletteOpen(false);
                        router.push(`${base}/wiki/${page.spaceKey}/${page.id}`);
                      }}
                    >
                      <FileText className="text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{page.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{page.spaceKey}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {data.meetings.length > 0 ? (
                <CommandGroup heading={tn("meetings")}>
                  {data.meetings.map((meeting) => (
                    <CommandItem
                      key={`meeting:${meeting.id}`}
                      value={`meeting:${meeting.id}`}
                      onSelect={() => {
                        setPaletteOpen(false);
                        router.push(`${base}/p/${meeting.projectKey}/meetings/${meeting.id}`);
                      }}
                    >
                      <CalendarDays className="text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{meeting.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{meeting.meetingDate}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {data.projects.length > 0 ? (
                <CommandGroup heading={t("projects")}>
                  {data.projects
                    .filter(
                      (project) => !needle || project.name.toLowerCase().includes(needle) || project.key.toLowerCase().includes(needle),
                    )
                    .map((project) => (
                      <CommandItem
                        key={`project:${project.key}`}
                        value={`project:${project.key}`}
                        onSelect={() => {
                          setPaletteOpen(false);
                          router.push(`${base}/p/${project.key}/board`);
                        }}
                      >
                        <ProjectIcon projectId={project.id} projectKey={project.key} iconKey={project.iconKey} />
                        <span className="min-w-0 flex-1 truncate">
                          [{project.key}] {project.name}
                        </span>
                      </CommandItem>
                    ))}
                </CommandGroup>
              ) : null}
              {visibleActions.length > 0 ? (
                <CommandGroup heading={t("actions")}>
                  {visibleActions.map((action) => (
                    <CommandItem key={action.id} value={`action:${action.id}`} onSelect={action.run}>
                      <Zap className="text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{action.label}</span>
                      {action.hint ? <CommandShortcut>{action.hint}</CommandShortcut> : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {visibleActions.length === 0 && data.issues.length === 0 && data.pages.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("noResults", { query: query.trim() })}</p>
              ) : null}
            </>
          )}
        </CommandList>
      </CommandDialog>

      {data !== null ? (
        <CreateIssueDialog
          key={projectFromPath() ?? data.firstProjectKey ?? "default"}
          workspaceId={data.workspaceId}
          projectKey={projectFromPath() ?? data.firstProjectKey ?? undefined}
          projects={data.projects}
          people={data.people}
          open={createOpen}
          onOpenChange={setCreateOpen}
          trigger={<button type="button" className="sr-only" aria-label={t("createIssue")} />}
        />
      ) : null}

      <ShortcutsDialog hideTrigger />
    </>
  );
}
