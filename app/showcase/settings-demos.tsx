"use client";

import { Hash, MessagesSquare, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AvatarUploader } from "@/components/auth/avatar-uploader";
import { IconPresetGrid } from "@/components/projects/icon-preset-grid";
import { ProjectIcon } from "@/components/projects/project-icon";
import { InviteDialog } from "@/components/settings/invite-dialog";
import { LargestFilesList } from "@/components/settings/largest-files-list";
import { MembersTable } from "@/components/settings/members-table";
import { PendingInvitesTable } from "@/components/settings/pending-invites-table";
import { StorageBreakdownBar } from "@/components/settings/storage-breakdown-bar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProjectIconPreset } from "@/lib/projects/icons";
import { type ChatTarget, chatBody, summarizeEvent } from "@/lib/webhooks/chat-format";
import { CHAT_PRESETS } from "@/lib/webhooks/chat-presets";
import { Section } from "./section";

const PRESET_ICONS: Record<ChatTarget, typeof Hash> = { slack: Hash, discord: MessagesSquare, teams: Users };
const SAMPLE_EVENT = {
  key: "ENG-42",
  title: "Fix login redirect loop",
  statusName: "In progress",
};

/** Slack/Discord/Teams preset tiles: picking one prefills the webhook URL prefix. */
function WebhookPresetPicker({ value, onChange }: { value: ChatTarget; onChange: (preset: ChatTarget) => void }) {
  const t = useTranslations("workspace");
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" data-slot="webhook-preset-picker">
      {CHAT_PRESETS.map((preset) => {
        const Icon = PRESET_ICONS[preset.id];
        const selected = preset.id === value;
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(preset.id)}
            className={
              selected
                ? "flex items-center gap-2 rounded-lg border border-primary bg-primary-subtle px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                : "flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
            }
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{t(`chatPreset.${preset.id}` as "chatPreset.slack")}</span>
              <span className="block truncate font-mono text-[11px] text-muted-foreground">{preset.urlPrefix}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Sample message for the selected preset: the rendered one-liner plus the exact JSON body that would be POSTed. */
function PresetPayloadPreview({ target }: { target: ChatTarget }) {
  const t = useTranslations("showcase.settings");
  const body = JSON.parse(chatBody(target, "ticket.created", SAMPLE_EVENT)) as Record<string, unknown>;
  return (
    <div className="flex flex-col gap-2" data-slot="preset-payload-preview">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("chatPresetPreview")}</p>
      <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm">{summarizeEvent("ticket.created", SAMPLE_EVENT)}</p>
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("chatPresetPayload")}</p>
      <pre className="w-full min-w-0 overflow-x-auto rounded-lg border border-border bg-muted p-3 font-mono text-xs">
        {JSON.stringify(body, null, 2)}
      </pre>
    </div>
  );
}

const DEMO_PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#0F766E"/><circle cx="32" cy="25" r="12" fill="#E6F2F0"/><rect x="9" y="41" width="46" height="23" rx="11" fill="#E6F2F0"/></svg>`,
)}`;

/** Local-only photo demo: crop/validation run for real, the bytes never leave the page. */
function AvatarPhotoDemo({ initialSrc }: { initialSrc: string | null }) {
  const [src, setSrc] = useState<string | null>(initialSrc);
  return (
    <AvatarUploader
      user={{ id: "showcase-ana", name: "Ana Novak" }}
      src={src}
      onUpload={(file) => {
        setSrc((old) => {
          if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
          return URL.createObjectURL(file);
        });
        return { ok: true };
      }}
      onRemove={() => {
        setSrc(null);
        return { ok: true };
      }}
    />
  );
}

/** Every Settings prototype component, with small illustrative examples. All state is local. */
export default function SettingsShowcase() {
  const t = useTranslations("showcase.settings");
  const tw = useTranslations("workspace");
  const [preset, setPreset] = useState<ProjectIconPreset>("rocket");
  const [chatPreset, setChatPreset] = useState<ChatTarget>("slack");
  const [chatUrl, setChatUrl] = useState("");
  const pickPreset = (id: ChatTarget) => {
    setChatPreset(id);
    setChatUrl(CHAT_PRESETS.find((p) => p.id === id)?.urlPrefix ?? "");
  };
  return (
    <>
      <Section title={t("sectionProjectIcons")} group="settings">
        <div className="flex items-center gap-2">
          <ProjectIcon projectId="demo-a" projectKey="ENG" iconKey={`preset:${preset}`} className="size-10" />
          <ProjectIcon projectId="demo-b" projectKey="AUTH" iconKey={null} className="size-10" />
        </div>
        <IconPresetGrid value={preset} onSelect={setPreset} />
      </Section>

      <Section title={t("sectionProfilePhoto")} nav={t("sectionProfilePhotoNav")} group="settings">
        <div className="flex max-w-2xl flex-col gap-4">
          <AvatarPhotoDemo initialSrc={null} />
          <AvatarPhotoDemo initialSrc={DEMO_PHOTO} />
          <p className="text-xs text-muted-foreground">{t("avatarPhotoHint")}</p>
        </div>
      </Section>

      <Section title={t("sectionMembers")} group="settings">
        <div className="flex justify-start">
          <InviteDialog />
        </div>
        <MembersTable />
        <p className="text-xs text-muted-foreground">{t("membersHint")}</p>
      </Section>

      <Section title={t("sectionInvitations")} group="settings">
        <PendingInvitesTable />
      </Section>

      <Section title={t("sectionStorage")} group="settings">
        <StorageBreakdownBar />
        <LargestFilesList />
      </Section>

      <Section title={t("sectionChatPresets")} nav={t("sectionChatPresetsNav")} group="settings">
        <div className="grid max-w-2xl gap-3 [&>*]:min-w-0">
          <WebhookPresetPicker value={chatPreset} onChange={pickPreset} />
          <p className="text-sm text-muted-foreground">
            {tw("chatPresetHint")}
            {chatPreset === "teams" ? ` ${tw("chatPresetTeamsHint")}` : ""}
          </p>
          <div className="grid gap-1.5">
            <Label htmlFor="chat-preset-url">{t("chatPresetUrl")}</Label>
            <Input
              id="chat-preset-url"
              value={chatUrl}
              onChange={(event) => setChatUrl(event.target.value)}
              placeholder={CHAT_PRESETS.find((p) => p.id === chatPreset)?.urlPrefix}
              className="font-mono"
            />
          </div>
          <PresetPayloadPreview target={chatPreset} />
        </div>
      </Section>
    </>
  );
}
