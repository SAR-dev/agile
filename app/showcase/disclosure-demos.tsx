"use client";

import { Link2, Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CollapsedComposer } from "@/components/disclosure/collapsed-composer";
import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";
import { CountPopover } from "@/components/disclosure/count-popover";
import { EditableValue } from "@/components/disclosure/editable-value";
import { SummaryList } from "@/components/disclosure/summary-list";
import { WatcherList } from "@/components/tickets/watcher-list";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";

const WATCHERS = [
  { id: "w-ana", name: "Ana Novak", reason: "reporter" as const },
  { id: "w-rafi", name: "Rafi Sayed", reason: "assignee" as const },
  { id: "w-kenji", name: "Kenji Tanaka", reason: "mentioned" as const },
];
const WATCHER_PEOPLE = [...WATCHERS.map(({ id, name }) => ({ id, name })), { id: "w-mira", name: "Mira Patel" }];
const ASSIGNEES = ["Rafi Sayed", "Ana Novak", "Kenji Tanaka"];
/** Component names are code identifiers, shown as mono captions. */
const CAPTION = {
  editable: "EditableValue",
  count: "CountPopover",
  summary: "SummaryList",
  composer: "CollapsedComposer",
  collapsible: "CollapsibleSection",
} as const;
const ITEMS = [1, 2, 3, 4, 5].map((n) => ({ id: `i-${n}`, n, blocker: n === 5 }));

/** The disclosure kit: editable value, count popover, summary list, Add menu, collapsed composer. */
export function DisclosureKitDemo() {
  const t = useTranslations("sharedUi.disclosureDemo");
  const [assignee, setAssignee] = React.useState(ASSIGNEES[0] ?? "");
  const [draft, setDraft] = React.useState("");
  const [watcherIds, setWatcherIds] = React.useState(() => WATCHERS.map((watcher) => watcher.id));
  const watchers = watcherIds.map((id) => WATCHERS.find((watcher) => watcher.id === id) ?? { id, name: "Mira Patel" });

  return (
    <div className="grid max-w-xl gap-5">
      <div className="flex flex-col gap-1">
        <span translate="no" className="font-mono text-xs text-muted-foreground">
          {CAPTION.editable}
        </span>
        <EditableValue label={t("assignee")} display={assignee}>
          {({ close }) => (
            <div className="flex flex-col gap-1">
              {ASSIGNEES.map((name) => (
                <Button
                  key={name}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="justify-start"
                  onClick={() => {
                    setAssignee(name);
                    close();
                  }}
                >
                  {name}
                </Button>
              ))}
            </div>
          )}
        </EditableValue>
        <EditableValue label={t("assignee")} display={assignee} readOnly>
          {null}
        </EditableValue>
      </div>

      <div className="flex flex-col gap-1">
        <span translate="no" className="font-mono text-xs text-muted-foreground">
          {CAPTION.count}
        </span>
        <CountPopover label={t("watching", { count: watchers.length })} ariaLabel={t("watchers")} contentClassName="p-0">
          <WatcherList
            people={WATCHER_PEOPLE}
            watchers={watchers}
            onToggle={(id, watching) => setWatcherIds((current) => (watching ? [...current, id] : current.filter((item) => item !== id)))}
          />
        </CountPopover>
      </div>

      <div className="flex flex-col gap-1">
        <span translate="no" className="font-mono text-xs text-muted-foreground">
          {CAPTION.summary}
        </span>
        <SummaryList
          items={ITEMS}
          getKey={(item) => item.id}
          // Show by exception: the open blocker stays visible although it is the fifth item.
          keepVisible={(item) => item.blocker}
          renderItem={(item) => (
            <div className="flex h-8 items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{t("item", { n: item.n })}</span>
              {item.blocker ? <Lozenge tone="danger">{t("blocker")}</Lozenge> : null}
            </div>
          )}
        />
      </div>

      <div className="flex flex-col gap-1">
        <span translate="no" className="font-mono text-xs text-muted-foreground">
          {CAPTION.collapsible}
        </span>
        <CollapsibleSectionGroup>
          <CollapsibleSection icon={Link2} title={t("collapsibleLinked")} count={2} hasValues summary={t("collapsibleSummary")}>
            <p className="text-sm">{t("collapsibleLinkedBody")}</p>
          </CollapsibleSection>
          <CollapsibleSection icon={Paperclip} title={t("collapsibleAttachments")} count={0} addLabel={t("collapsibleAttachments")}>
            {(_open, adding) =>
              adding ? (
                <div data-add-form>
                  <Textarea aria-label={t("collapsibleAttachments")} placeholder={t("collapsibleAttachmentsBody")} />
                </div>
              ) : null
            }
          </CollapsibleSection>
        </CollapsibleSectionGroup>
      </div>

      <div className="flex flex-col gap-1">
        <span translate="no" className="font-mono text-xs text-muted-foreground">
          {CAPTION.composer}
        </span>
        <CollapsedComposer placeholder={t("composerPlaceholder")} isEmpty={draft.trim() === ""}>
          <Textarea aria-label={t("composerPlaceholder")} value={draft} onChange={(event) => setDraft(event.target.value)} />
        </CollapsedComposer>
      </div>
    </div>
  );
}
