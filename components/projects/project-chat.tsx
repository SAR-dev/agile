"use client";

import { useChat } from "@ai-sdk/react";
import { Copy, Loader2, Send, Square, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { type ProjectChatMessage, useProjectChat } from "./project-chat-provider";

type ProjectChatProps = {
  sampleTicketKey?: string | null;
};

export function ProjectChat({ sampleTicketKey = null }: ProjectChatProps) {
  const t = useTranslations("projectChat");
  const { chat, finishReasons, omitted, finishedCount, hydrateOnce, persistMessages, clearHistory } = useProjectChat();
  const { messages, sendMessage, status, stop, regenerate, error, setMessages } = useChat<ProjectChatMessage>({ chat });
  const [input, setInput] = React.useState("");
  const [announced, setAnnounced] = React.useState("");
  const initialFinishedRef = React.useRef(finishedCount);

  React.useEffect(() => {
    hydrateOnce(setMessages);
  }, [hydrateOnce, setMessages]);

  React.useEffect(() => {
    persistMessages(messages);
  }, [messages, persistMessages]);

  // Announce only when a reply finishes, not on every streamed chunk.
  React.useEffect(() => {
    if (finishedCount > initialFinishedRef.current) {
      initialFinishedRef.current = finishedCount;
      setAnnounced(t("announced"));
    }
  }, [finishedCount, t]);

  const busy = status === "submitted" || status === "streaming";
  const submitted = status === "submitted";
  const lastMessage = messages.at(-1);

  const submit = () => {
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setAnnounced("");
    sendMessage({ text: trimmed });
    setInput("");
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const textOf = (message: ProjectChatMessage): string =>
    (message.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join("");

  const parseError = (raw: string): string => {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed?.error?.message) return parsed.error.message;
    } catch {
      // Not JSON; fall back to raw message.
    }
    return raw || t("error");
  };

  const suggestionTexts = [
    sampleTicketKey ? t("suggestions.summarizeTicket", { key: sampleTicketKey }) : t("suggestions.summarize"),
    t("suggestions.atRisk"),
    t("suggestions.overloaded"),
    t("suggestions.status"),
  ];

  const activeOmitted = React.useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const value = messages[i]?.metadata?.omitted;
      if (typeof value === "number") return value;
    }
    return omitted ?? 0;
  }, [messages, omitted]);

  return (
    <div className="flex h-full flex-col gap-3">
      <div aria-live="polite" className="sr-only">
        {announced}
      </div>
      {activeOmitted > 0 ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          {t("omittedNote", { count: activeOmitted })}
        </p>
      ) : null}
      {messages.length === 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
          <div className="flex flex-wrap gap-2">
            {suggestionTexts.map((suggestion) => (
              <Button key={suggestion} type="button" variant="secondary" size="sm" onClick={() => setInput(suggestion)}>
                {suggestion}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex-1 space-y-3 overflow-y-auto">
        {messages.map((message) => {
          const text = textOf(message);
          const reason = message.metadata?.finishReason ?? finishReasons[message.id];
          const streamingReply = busy && message.id === lastMessage?.id && message.role === "assistant";
          const incomplete = message.role === "assistant" && !streamingReply && reason !== "stop";
          return (
            <div key={message.id} className={`rounded-lg border border-border p-3 ${message.role === "user" ? "bg-muted/40" : "bg-card"}`}>
              <div className="mb-1 text-xs font-medium text-muted-foreground">{message.role === "user" ? t("you") : t("assistant")}</div>
              <div className="whitespace-pre-wrap text-sm">{text}</div>
              {incomplete ? <p className="mt-2 text-xs text-destructive">{t("incomplete")}</p> : null}
              {message.role === "assistant" ? (
                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(text)
                        .then(() => toast.success(t("copied")))
                        .catch(() => toast.error(t("copy")))
                    }
                  >
                    <Copy className="size-4" aria-hidden="true" /> {t("copy")}
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {error ? (
        <div role="alert" className="text-xs text-destructive">
          {parseError(error.message)}
          <Button type="button" variant="link" size="sm" onClick={() => void regenerate()}>
            {t("retry")}
          </Button>
        </div>
      ) : null}
      <div className="flex items-end gap-2">
        <textarea
          className="min-h-16 flex-1 resize-none rounded-lg border border-border bg-card px-3 py-2 text-sm"
          placeholder={t("placeholder")}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={busy}
        />
        <div className="flex flex-col gap-2">
          {busy ? (
            <Button type="button" variant="secondary" size="sm" onClick={() => stop()}>
              <Square className="size-4" aria-hidden="true" /> {t("stop")}
            </Button>
          ) : null}
          <Button type="button" size="sm" disabled={!input.trim() || busy} onClick={submit}>
            {submitted ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}{" "}
            {t("send")}
          </Button>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={() => clearHistory(setMessages)} disabled={messages.length === 0 && !busy}>
          <Trash2 className="size-4" aria-hidden="true" /> {t("clear")}
        </Button>
      </div>
    </div>
  );
}
