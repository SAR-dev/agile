"use client";

import { Unlink } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { setProjectSpaceAction } from "@/app/actions/project-nav";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import { PROJECT_NAV_CHANGED } from "@/lib/projects/icons";

type SpaceRow = { id: string; key: string; name: string };

/**
 * Project settings: link/unlink wiki spaces (D1). The linked ones also feed the project
 * sidebar's Docs group and the Overview's recent docs; unlinked options are spaces the
 * caller can already access.
 */
export function ProjectSpacesClient({
  workspaceId,
  projectKey,
  initialLinked,
  available,
  canManage,
}: {
  workspaceId: string;
  projectKey: string;
  initialLinked: SpaceRow[];
  available: SpaceRow[];
  canManage: boolean;
}) {
  const t = useTranslations("projectSettings");
  const [linked, setLinked] = React.useState(initialLinked);
  const [options, setOptions] = React.useState(available);
  const [choice, setChoice] = React.useState(available[0]?.id ?? "");
  const { pending, run } = useActionFeedback();

  React.useEffect(() => setLinked(initialLinked), [initialLinked]);
  React.useEffect(() => {
    setOptions(available);
    setChoice((current) => (available.some((space) => space.id === current) ? current : (available[0]?.id ?? "")));
  }, [available]);

  const setLink = async (space: SpaceRow, linkedNow: boolean) => {
    const result = await run(() => setProjectSpaceAction({ workspaceId, projectKey, spaceId: space.id, linked: linkedNow }), {
      success: linkedNow ? t("spaceLinked") : t("spaceUnlinked"),
    });
    if (!result.ok) return;
    // The shell caches the project sidebar; its Docs entry depends on what is linked.
    window.dispatchEvent(new Event(PROJECT_NAV_CHANGED));
    const byKey = (a: SpaceRow, b: SpaceRow) => a.key.localeCompare(b.key);
    setLinked((prev) => (linkedNow ? [...prev, space].sort(byKey) : prev.filter((row) => row.id !== space.id)));
    setOptions((prev) => (linkedNow ? prev.filter((row) => row.id !== space.id) : [...prev, space].sort(byKey)));
    if (linkedNow) setChoice((current) => (current === space.id ? "" : current));
  };

  const chosen = options.find((space) => space.id === choice) ?? null;

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("spacesTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("spacesHint")}</p>
      {linked.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("spacesEmpty")}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border">
          {linked.map((space) => (
            <li key={space.id} className="flex h-9 items-center gap-2 px-2.5">
              <span className="font-mono text-xs text-muted-foreground">{space.key}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{space.name}</span>
              {canManage ? (
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => void setLink(space, false)}>
                  <Unlink aria-hidden="true" className="size-4" />
                  {t("unlinkSpace")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Select value={choice} onValueChange={setChoice} disabled={pending || options.length === 0}>
            <SelectTrigger id="project-link-space" className="w-64" aria-label={t("spacePick")}>
              <SelectValue placeholder={t("spacePick")} />
            </SelectTrigger>
            <SelectContent>
              {options.map((space) => (
                <SelectItem key={space.id} value={space.id}>
                  {space.key} · {space.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" disabled={pending || !chosen} onClick={() => chosen && void setLink(chosen, true)}>
            {t("linkSpace")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
