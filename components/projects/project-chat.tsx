"use client";

import { useChat } from "@ai-sdk/react";
import { ArrowDown, Bot, Loader2, Send, Square, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { COMPOSER_FRAME, COMPOSER_PLAIN_FIELD } from "@/components/comments/comment-composer-frame";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import { type ProjectChatMessage, useProjectChat } from "./project-chat-provider";
import { ProjectChatText } from "./project-chat-text";

type ProjectChatProps = {
  sampleTicketKey?: string | null;
};

export function ProjectChat({ sampleTicketKey = null }: ProjectChatProps) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { chat, finishReasons, finishedCount, projectKey, workspaceSlug, hydrateOnce, persistMessages, clearHistory } = useProjectChat();
  const { messages, sendMessage, status, stop, regenerate, error, setMessages } = useChat<ProjectChatMessage>({ chat });
  const [input, setInput] = React.useState("");
  const [announced, setAnnounced] = React.useState("");
  const [confirmClear, setConfirmClear] = React.useState(false);
  const [showScrollDown, setShowScrollDown] = React.useState(false);
  const initialFinishedRef = React.useRef(finishedCount);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const stickToBottomRef = React.useRef(true);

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

  // Keep the newest content in view while streaming, unless the reader has
  // scrolled up to re-read; then offer a way back down instead of fighting them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: messages/status/error are triggers, not values read here
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, status, error]);

  // Grow the composer with the draft, up to a cap, then scroll inside it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `input` is the trigger - the height is measured from the DOM, not the state
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [input]);

  const busy = status === "submitted" || status === "streaming";
  const submitted = status === "submitted";
  const lastMessage = messages.at(-1);

  const scrollToBottom = () => {
    stickToBottomRef.current = true;
    setShowScrollDown(false);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    stickToBottomRef.current = nearBottom;
    setShowScrollDown(!nearBottom);
  };

  const submitText = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || busy) return;
    stickToBottomRef.current = true;
    setShowScrollDown(false);
    setConfirmClear(false);
    setAnnounced("");
    sendMessage({ text: trimmed });
    setInput("");
    textareaRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    // Confirming an IME conversion also sends Enter (keyCode 229 on Safari);
    // that Enter belongs to the conversion, not to submitting the half-typed question.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submitText(input);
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

  const onClearConfirmed = () => {
    setConfirmClear(false);
    clearHistory(setMessages);
    textareaRef.current?.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div aria-live="polite" className="sr-only">
        {announced}
      </div>
      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {messages.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <p className="text-base font-medium">{t("empty")}</p>
            <p className="mt-5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("suggestionsLabel")}</p>
            <div className="mt-2 flex flex-col gap-2">
              {suggestionTexts.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="secondary"
                  className="h-auto justify-start px-3 py-2 whitespace-normal"
                  onClick={() => submitText(suggestion)}
                  disabled={busy}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6 px-4 py-4 sm:px-5">
            {messages.map((message) => {
              const text = textOf(message);
              const reason = message.metadata?.finishReason ?? finishReasons[message.id];
              const streamingReply = busy && message.id === lastMessage?.id && message.role === "assistant";
              if (message.role === "assistant" && !text && !streamingReply) return null;
              const incomplete = message.role === "assistant" && !streamingReply && reason !== "stop";
              const omitted = message.metadata?.omitted;
              return (
                <div key={message.id} className={cn("flex flex-col gap-1.5", message.role === "user" ? "items-end" : "items-start")}>
                  <div className={cn("flex items-center gap-2", message.role === "assistant" && "w-full justify-between")}>
                    <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      {message.role === "assistant" ? <Bot className="size-4" aria-hidden="true" /> : null}
                      {message.role === "user" ? t("you") : t("assistant")}
                    </span>
                    {message.role === "assistant" && text && !streamingReply ? (
                      <CopyButton value={text} label={t("copy")} copiedLabel={t("copied")} iconOnly variant="ghost" />
                    ) : null}
                  </div>
                  {message.role === "user" ? (
                    <div className="max-w-[85%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap break-words">{text}</div>
                  ) : streamingReply && !text ? (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t("thinking")}
                    </p>
                  ) : (
                    <div className="w-full min-w-0 text-sm leading-relaxed">
                      <ProjectChatText text={text} projectKey={projectKey} workspaceSlug={workspaceSlug} />
                    </div>
                  )}
                  {incomplete ? <p className="text-xs text-muted-foreground">{t("incomplete")}</p> : null}
                  {message.role === "assistant" && typeof omitted === "number" && omitted > 0 ? (
                    <p className="text-xs text-muted-foreground">{t("omittedNote", { count: omitted })}</p>
                  ) : null}
                </div>
              );
            })}
            {error ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
              >
                <span>{parseError(error.message)}</span>
                <Button type="button" variant="link" size="sm" onClick={() => void regenerate()}>
                  {t("retry")}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
      <div className="relative shrink-0 border-t border-border px-3 py-3 sm:px-4">
        {showScrollDown ? (
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            aria-label={t("scrollToBottom")}
            title={t("scrollToBottom")}
            className="absolute -top-11 right-4 shadow-md"
            onClick={scrollToBottom}
          >
            <ArrowDown className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
        {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: clicking the frame padding only focuses the textarea, which is itself keyboard reachable */}
        <div
          className={cn(COMPOSER_FRAME, "p-2")}
          onClick={(event) => {
            if (event.target === event.currentTarget) textareaRef.current?.focus();
          }}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            className={cn(COMPOSER_PLAIN_FIELD, "max-h-36 min-h-6 w-full resize-none px-1 py-0.5")}
            aria-label={t("placeholder")}
            placeholder={t("placeholder")}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <div className="flex items-center gap-2 px-1">
            <span className="flex min-w-0 flex-1 items-center gap-1">
              {confirmClear ? (
                <>
                  <span className="text-xs">{t("clearConfirm")}</span>
                  <Button type="button" variant="destructive" size="sm" onClick={onClearConfirmed}>
                    {t("delete")}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
                    {tc("cancel")}
                  </Button>
                </>
              ) : (
                <>
                  {messages.length > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("clear")}
                      title={t("clear")}
                      onClick={() => setConfirmClear(true)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  ) : null}
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={t("enterToSend")}>
                    {t("enterToSend")}
                  </span>
                </>
              )}
            </span>
            {busy ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => stop()}>
                <Square className="size-4" aria-hidden="true" /> {t("stop")}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={!input.trim() || busy}
              onClick={() => submitText(input)}
              aria-label={busy && submitted ? t("thinking") : undefined}
            >
              {submitted ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}{" "}
              {t("send")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
