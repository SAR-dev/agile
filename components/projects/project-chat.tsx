"use client";

import { useChat } from "@ai-sdk/react";
import { Bot, Copy, Loader2, Send, Square, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useProjectChat } from "./project-chat-provider";

export function ProjectChat() {
  const t = useTranslations("projectChat");
  const { chat, onFinishRef, locale } = useProjectChat();
  const { messages, sendMessage, status, stop, regenerate, error, setMessages } = useChat({ chat });

  const [input, setInput] = React.useState("");
  const [finishReasons, setFinishReasons] = React.useState<Record<string, string>>({});
  const [announced, setAnnounced] = React.useState("");

  React.useEffect(() => {
    onFinishRef.current = (event) => {
      if (event.finishReason) setFinishReasons((prev) => ({ ...prev, [event.message.id]: event.finishReason! }));
      setAnnounced(t("announced"));
    };
    return () => {
      onFinishRef.current = null;
    };
  }, [onFinishRef, t]);

  React.useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  const busy = status === "submitted" || status === "streaming";
  const submitted = status === "submitted";

  const submit = () => {
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    sendMessage({ text: trimmed });
    setInput("");
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const textOf = (message: (typeof messages)[number]): string =>
    (message.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join("");

  const parseError = (raw: string): string => {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed?.error?.message) return parsed.error.message;
    } catch {
      // Not JSON
    }
    return raw || t("error");
  };

  const suggestionTexts = [t("suggestions.summarize"), t("suggestions.atRisk"), t("suggestions.overloaded"), t("suggestions.status")];

  return (
    <div className="flex h-full flex-col gap-3">
      <div aria-live="polite" className="sr-only">
        {announced}
      </div>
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
          const reason = finishReasons[message.id];
          const incomplete = message.role === "assistant" && reason !== undefined && reason !== "stop";
          return (
            <div key={message.id} className={`rounded-lg border border-border p-3 ${message.role === "user" ? "bg-muted/40" : "bg-card"}`}>
              <div className="mb-1 text-xs font-medium text-muted-foreground">{message.role === "user" ? "You" : "Assistant"}</div>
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
                    <Copy className="size-3.5" /> {t("copy")}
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
              <Square className="size-3.5" /> {t("stop")}
            </Button>
          ) : null}
          <Button type="button" size="sm" disabled={!input.trim() || busy} onClick={submit}>
            {submitted ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} {t("send")}
          </Button>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={() => setMessages([])}>
          <Trash2 className="size-3.5" /> {t("clear")}
        </Button>
      </div>
    </div>
  );
}
