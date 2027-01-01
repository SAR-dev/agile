"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { setProjectChatNameAction } from "@/app/actions/projects";
import { Section } from "@/components/system/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_CHAT_NAME } from "@/lib/ai/chat-name";
import { useUnsavedGuard } from "./use-unsaved-guard";

type Props = { workspaceId: string; projectKey: string; initial: string };

/** What the AI chat is called inside this project. Shown only to people who can change it, and only with AI available. */
export function ChatNameSection({ workspaceId, projectKey, initial }: Props) {
  const t = useTranslations("projectSettings");
  const router = useRouter();
  const [name, setName] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  useUnsavedGuard(name !== saved);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await setProjectChatNameAction({ workspaceId, key: projectKey, name });
      if (!result.ok) return void toast.error(result.error.message);
      setName(result.data.name ?? "");
      setSaved(result.data.name ?? "");
      toast.success(t("chatNameSaved"));
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      className="max-w-2xl gap-3 rounded-lg border border-border bg-card p-4"
      titleClassName="text-base font-semibold"
      title={t("chatName")}
      description={t("chatNameHint", { max: MAX_CHAT_NAME })}
    >
      <form onSubmit={save} className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t("chatName")}
          className="w-64"
          maxLength={MAX_CHAT_NAME}
          placeholder={t("chatNameDefault")}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" variant="secondary" size="sm" disabled={busy}>
          {t("chatNameSave")}
        </Button>
      </form>
    </Section>
  );
}
