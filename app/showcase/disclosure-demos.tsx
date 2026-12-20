"use client";

import { CheckSquare, Link2, Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { AddMenu } from "@/components/disclosure/add-menu";
import { CollapsedComposer } from "@/components/disclosure/collapsed-composer";
import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";
import { CountPopover } from "@/components/disclosure/count-popover";
import { EditableValue } from "@/components/disclosure/editable-value";
import { SummaryList } from "@/components/disclosure/summary-list";
import { useRevealed } from "@/components/disclosure/use-revealed";
import { WatcherList } from "@/components/issues/watcher-list";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";

const WATCHERS = [
  { id: "w-ana", name: "Ana Novak", reason: "reporter" as const },
  { id: "w-rafi", name: "Rafi Sayed", reason: "assignee" as const },
  { id: "w-kenji", name: "Kenji Tanaka", reason: "mentioned" as const },
];
const ASSIGNEES = ["Rafi Sayed", "Ana Novak", "Kenji Tanaka"];
/** Component names are code identifiers, shown as mono captions. */
const CAPTION = {
  editable: "EditableValue",
  count: "CountPopover",
  summary: "SummaryList",
  add: "AddMenu + useRevealed",
  composer: "CollapsedComposer",
  collapsible: "CollapsibleSection",
} as const;
const ITEMS = [1, 2, 3, 4, 5].map((n) => ({ id: `i-${n}`, n, blocker: n === 5 }));

/** The disclosure kit: editable value, count popover, summary list, Add menu, collapsed composer. */
export function DisclosureKitDemo() {
  const t = useTranslations("sharedUi.disclosureDemo");
  const [assignee, setAssignee] = React.useState(ASSIGNEES[0] ?? "");
  const [draft, setDraft] = React.useState("");
  const revealed = useRevealed<"checklist" | "attachment">();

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
        <CountPopover label={t("watching", { count: WATCHERS.length })} ariaLabel={t("watchers")}>
          <WatcherList watchers={WATCHERS} onAdd={() => undefined} onRemove={() => undefined} />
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

      <div className="flex flex-col gap-2">
        <span translate="no" className="font-mono text-xs text-muted-foreground">
          {CAPTION.add}
        </span>
        <div>
          <AddMenu
            items={[
              {
                id: "checklist",
                label: t("addChecklist"),
                icon: CheckSquare,
                onSelect: () => revealed.reveal("checklist"),
                hidden: revealed.isRevealed("checklist"),
              },
              {
                id: "attachment",
                label: t("addAttachment"),
                icon: Paperclip,
                onSelect: () => revealed.reveal("attachment"),
                hidden: revealed.isRevealed("attachment"),
              },
            ]}
          />
        </div>
        {revealed.isRevealed("checklist") ? (
          <p className="rounded-lg border border-border bg-card p-3 text-sm">{t("checklistRevealed")}</p>
        ) : null}
        {revealed.isRevealed("attachment") ? (
          <p className="rounded-lg border border-border bg-card p-3 text-sm">{t("attachmentRevealed")}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <span translate="no" className="font-mono text-xs text-muted-foreground">
          {CAPTION.collapsible}
        </span>
        <CollapsibleSectionGroup>
          <CollapsibleSection icon={Link2} title={t("collapsibleLinked")} count={2} hasValues summary={t("collapsibleSummary")}>
            <p className="text-sm">{t("collapsibleLinkedBody")}</p>
          </CollapsibleSection>
          <CollapsibleSection icon={Paperclip} title={t("collapsibleAttachments")}>
            <p className="text-sm">{t("collapsibleAttachmentsBody")}</p>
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
