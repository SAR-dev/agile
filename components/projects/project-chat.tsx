"use client";

import { useChat } from "@ai-sdk/react";
import { ArrowDown, ArrowUp, AtSign, Cat, Loader2, Paperclip, Pencil, RefreshCw, Square, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { COMPOSER_FRAME, COMPOSER_PLAIN_FIELD } from "@/components/comments/comment-composer-frame";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Skeleton } from "@/components/ui/skeleton";
import { chatFileAccept, MAX_FILES_PER_QUESTION } from "@/lib/ai/chat-file-limits";
import { type ChatReference, MAX_REFERENCES } from "@/lib/ai/reference-types";
import { welcomeKey } from "@/lib/ai/welcome";
import { formatDateTime, formatTimeOfDay } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { ProjectChatEdit } from "./project-chat-edit";
import { FileLinks, PendingFileChips } from "./project-chat-files";
import { ProjectChatHistory } from "./project-chat-history";
import { type ProjectChatMessage, useProjectChat } from "./project-chat-provider";
import { mentionAt, ReferenceChips, ReferencePicker, UsedReferences, useReferenceSearch } from "./project-chat-references";
import { ProjectChatText } from "./project-chat-text";
import { ProjectChatTitle } from "./project-chat-title";

/** Replies whose chip changes were applied. Outlives the view, so a removed chip is not added back on return. */
const appliedReplies = new WeakMap<object, Set<string>>();

/** `historyInView`: history is already listed beside the chat, so it never replaces the conversation. */
type ProjectChatProps = { sampleTicketKey?: string | null; historyInView?: boolean };

export function ProjectChat({ sampleTicketKey = null, historyInView = false }: ProjectChatProps) {
  const { chat, view, ensureLoaded, showChat } = useProjectChat();

  React.useEffect(() => {
    ensureLoaded();
  }, [ensureLoaded]);

  // Closing the panel or leaving the page returns to the conversation.
  React.useEffect(() => showChat, [showChat]);

  if (view === "history" && !historyInView) return <ProjectChatHistory />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ProjectChatTitle />
      <div className="min-h-0 flex-1">
        <Conversation key={chat.id} sampleTicketKey={sampleTicketKey} />
      </div>
    </div>
  );
}

function Conversation({ sampleTicketKey }: { sampleTicketKey: string | null }) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const {
    chat,
    status: loadStatus,
    finishedCount,
    projectKey,
    workspaceSlug,
    locale,
    user,
    retryLoad,
    deleteChat,
    references,
    addReferences,
    removeReferences,
    detachReference,
    uploads,
    pendingFiles,
    addFiles,
    removeFile,
    clearFiles,
    getDraft,
    setDraft,
  } = useProjectChat();
  const { messages, sendMessage, status, stop, regenerate, error } = useChat<ProjectChatMessage>({ chat });
  // The view is keyed by chat id, so this reads the draft of the chat on screen.
  const [input, setInput] = React.useState(() => getDraft(chat.id));
  React.useEffect(() => setDraft(chat.id, input), [chat.id, input, setDraft]);
  const [announced, setAnnounced] = React.useState("");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleteFailed, setDeleteFailed] = React.useState(false);
  const [removeFailed, setRemoveFailed] = React.useState(false);
  const [showScrollDown, setShowScrollDown] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const initialFinishedRef = React.useRef(finishedCount);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const stickToBottomRef = React.useRef(true);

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
  }, [messages, status, error, loadStatus]);

  // Grow the composer with the draft, up to a cap, then scroll inside it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `input` is the trigger - the height is measured from the DOM, not the state
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [input]);

  const ready = loadStatus === "ready";
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const filesFull = pendingFiles.length >= MAX_FILES_PER_QUESTION;
  // A failed file must be removed first, so it is never left out without the person noticing.
  const filesWaiting = pendingFiles.some((file) => !file.id);

  const pickerId = React.useId();
  const [caret, setCaret] = React.useState(0);
  const [composing, setComposing] = React.useState(false);
  const [dismissedAt, setDismissedAt] = React.useState<number | null>(null);
  const [activeOption, setActiveOption] = React.useState(0);
  const mention = ready ? mentionAt(input, caret) : null;
  const full = references.length >= MAX_REFERENCES;
  const pickerOpen = mention !== null && mention.start !== dismissedAt && !full;
  const results = useReferenceSearch(workspaceSlug, projectKey, pickerOpen && !composing ? mention.query : null);
  const options = results?.filter((item) => !references.some((chosen) => chosen.id === item.id)) ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new query is the trigger for going back to the first option
  React.useEffect(() => setActiveOption(0), [mention?.query]);

  // Chips the server picked up or dropped are applied once per reply. Loaded chats carry neither.
  React.useEffect(() => {
    const reply = messages.at(-1);
    const applied = appliedReplies.get(chat) ?? new Set<string>();
    if (reply?.role !== "assistant" || applied.has(reply.id)) return;
    const { added, missing } = reply.metadata ?? {};
    if (!added?.length && !missing?.length) return;
    appliedReplies.set(chat, applied.add(reply.id));
    if (missing?.length) removeReferences(chat.id, missing);
    if (added?.length) addReferences(chat.id, added);
  }, [messages, chat, addReferences, removeReferences]);

  const pick = (reference: ChatReference) => {
    if (!mention) return;
    const next = input.slice(0, mention.start) + input.slice(caret);
    addReferences(chat.id, [reference]);
    setInput(next);
    setCaret(mention.start);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(mention.start, mention.start);
    });
  };

  const startMention = () => {
    const el = textareaRef.current;
    const at = el?.selectionStart ?? input.length;
    const before = input.slice(0, at);
    const insert = before && !/\s$/.test(before) ? " @" : "@";
    setInput(before + insert + input.slice(at));
    setDismissedAt(null);
    setCaret(at + insert.length);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + insert.length, at + insert.length);
    });
  };
  const busy = status === "submitted" || status === "streaming";
  const submitted = status === "submitted";
  const lastMessage = messages.at(-1);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const lastQuestionId = messages.findLast((message) => message.role === "user")?.id;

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

  /** With `messageId`, replaces that question and everything after it, keeping the composer's draft. */
  const submitText = (value: string, messageId?: string) => {
    const trimmed = value.trim();
    if (!trimmed || busy || !ready || (!messageId && filesWaiting)) return;
    setEditingId(null);
    stickToBottomRef.current = true;
    setShowScrollDown(false);
    setConfirmDelete(false);
    setDeleteFailed(false);
    setRemoveFailed(false);
    setAnnounced("");
    // A rewritten question keeps its original time, as the saved copy does.
    const original = messages.find((message) => message.id === messageId)?.metadata;
    const createdAt = original?.createdAt ?? new Date().toISOString();
    // A rewritten question keeps its files; a new one takes those in the composer.
    const files = messageId ? original?.files : pendingFiles.flatMap(({ id, name, sizeBytes }) => (id ? [{ id, name, sizeBytes }] : []));
    sendMessage({ text: trimmed, messageId, metadata: { createdAt, ...(files?.length ? { files } : {}) } });
    if (!messageId) {
      setInput("");
      clearFiles(chat.id);
    }
    textareaRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (pickerOpen && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
      const count = options?.length ?? 0;
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissedAt(mention.start);
        return;
      }
      if (count > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        setActiveOption((current) => (current + (event.key === "ArrowDown" ? 1 : count - 1)) % count);
        return;
      }
      const choice = options?.[activeOption];
      if (choice && (event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
        event.preventDefault();
        pick(choice);
        return;
      }
    }
    if (event.key !== "Enter" || event.shiftKey) return;
    // Confirming an IME conversion also sends Enter (keyCode 229 on Safari);
    // that Enter belongs to the conversion, not to submitting the half-typed question.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submitText(input);
  };

  const textOf = (message: ProjectChatMessage): string =>
    (message.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join("");

  /** Asks the latest question again. If no new text arrives, the previous answer goes back on screen. */
  const regenerateLast = async () => {
    const previous = lastMessage?.role === "assistant" && textOf(lastMessage) ? lastMessage : null;
    setEditingId(null);
    stickToBottomRef.current = true;
    setShowScrollDown(false);
    setAnnounced("");
    // Resolves when the reply ends, failed or not.
    await regenerate();
    const reply = chat.messages.at(-1);
    if (!previous || (reply?.role === "assistant" && textOf(reply))) return;
    chat.messages = [...(reply?.role === "assistant" ? chat.messages.slice(0, -1) : chat.messages), previous];
  };

  const parseError = (raw: string): string => {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed?.error?.message) return parsed.error.message;
    } catch {
      // Not JSON; fall back to raw message.
    }
    return raw || t("error");
  };

  // With something attached, the questions are about that rather than the whole project.
  const suggestionTexts =
    references.length > 0
      ? [t("suggestions.summarizeThis"), t("suggestions.blocking"), t("suggestions.actionItems")]
      : [
          sampleTicketKey ? t("suggestions.summarizeTicket", { key: sampleTicketKey }) : t("suggestions.summarize"),
          t("suggestions.atRisk"),
          t("suggestions.overloaded"),
          t("suggestions.status"),
        ];

  const onDeleteConfirmed = async () => {
    setConfirmDelete(false);
    setDeleteFailed(false);
    // On success the provider swaps in an empty chat, which replaces this view.
    if (!(await deleteChat(chat.id))) setDeleteFailed(true);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div aria-live="polite" className="sr-only">
        {announced}
      </div>
      <div
        ref={scrollRef}
        data-slot="project-chat-scroll"
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {loadStatus === "loading" ? (
          <div aria-busy="true" className="flex flex-col gap-3 px-4 py-4 sm:px-5">
            <Skeleton className="ml-auto h-9 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <span className="sr-only">{t("loading")}</span>
          </div>
        ) : loadStatus === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-2 px-4 py-6 sm:px-5">
            <p className="text-sm">{t("loadError")}</p>
            <Button type="button" variant="secondary" size="sm" onClick={retryLoad}>
              {t("retry")}
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <p className="text-base font-medium">
              {t(`welcome.${welcomeKey({ now: new Date(), seed: chat.id, attached: references.length })}`, {
                project: projectKey,
                name: references[0]?.label ?? "",
                count: references.length,
              })}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{t("empty")}</p>
            <p className="mt-5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("suggestionsLabel")}</p>
            <div className="mt-2 flex flex-col gap-2">
              {suggestionTexts.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="secondary"
                  className="h-auto justify-start px-3 py-2 whitespace-normal"
                  onClick={() => submitText(suggestion)}
                  disabled={busy || filesWaiting}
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
              const reason = message.metadata?.finishReason;
              const streamingReply = busy && message.id === lastMessage?.id && message.role === "assistant";
              if (message.role === "assistant" && !text && !streamingReply) return null;
              const incomplete = message.role === "assistant" && !streamingReply && reason !== "stop";
              const omitted = message.metadata?.omitted;
              const editable = message.id === lastQuestionId && ready && !busy;
              const editing = editable && editingId === message.id;
              const mine = message.role === "user";
              const createdAt = message.metadata?.createdAt;
              const canRegenerate = !mine && message.id === lastMessage?.id && ready && !busy && !error;
              const showActions = !editing && !streamingReply && Boolean(text);
              return (
                <div key={message.id} data-role={message.role} className="flex gap-2.5">
                  {mine ? (
                    <UserAvatar id={user?.id} name={user?.name ?? t("you")} src={user?.avatarUrl} className="size-7" />
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted">
                      <Cat className="size-4" aria-hidden="true" />
                    </span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                      <span className="font-semibold">{mine ? t("you") : t("assistant")}</span>
                      {createdAt ? (
                        <time dateTime={createdAt} title={formatDateTime(createdAt, locale, timeZone)} className="text-muted-foreground">
                          {new Date(createdAt).toDateString() === new Date().toDateString()
                            ? formatTimeOfDay(createdAt, locale, timeZone)
                            : formatDateTime(createdAt, locale, timeZone)}
                        </time>
                      ) : null}
                    </p>
                    {editing ? (
                      <ProjectChatEdit
                        text={text}
                        onSave={(next) => submitText(next, message.id)}
                        onCancel={() => {
                          setEditingId(null);
                          textareaRef.current?.focus();
                        }}
                      />
                    ) : message.role === "user" ? (
                      <div className="max-w-full rounded-lg rounded-tl-sm bg-muted px-3 py-2 text-sm whitespace-pre-wrap break-words">
                        {text}
                      </div>
                    ) : streamingReply && !text ? (
                      <p className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t("thinking")}
                      </p>
                    ) : (
                      <div className="w-full min-w-0 text-sm leading-relaxed">
                        <ProjectChatText text={text} projectKey={projectKey} workspaceSlug={workspaceSlug} />
                      </div>
                    )}
                    {message.metadata?.files?.length ? (
                      <FileLinks label={t("files")} files={message.metadata.files} base="ai-chat-files" />
                    ) : null}
                    {message.metadata?.referenceFiles?.length ? (
                      <FileLinks label={t("referenceFiles")} files={message.metadata.referenceFiles} base="attachments" />
                    ) : null}
                    {message.metadata?.shortenedFiles?.length ? (
                      <p className="text-xs text-muted-foreground">
                        {t("filesShortened", { names: message.metadata.shortenedFiles.join(", ") })}
                      </p>
                    ) : null}
                    {message.role === "assistant" && message.metadata?.references?.length ? (
                      <UsedReferences references={message.metadata.references} workspaceSlug={workspaceSlug} />
                    ) : null}
                    {message.metadata?.missing?.length ? (
                      <p className="text-xs text-muted-foreground">{t("referencesMissing", { count: message.metadata.missing.length })}</p>
                    ) : null}
                    {message.metadata?.shortened?.length ? (
                      <p className="text-xs text-muted-foreground">
                        {t("referencesShortened", { names: message.metadata.shortened.join(", ") })}
                      </p>
                    ) : null}
                    {incomplete ? <p className="text-xs text-muted-foreground">{t("incomplete")}</p> : null}
                    {message.role === "assistant" && typeof omitted === "number" && omitted > 0 ? (
                      <p className="text-xs text-muted-foreground">{t("omittedNote", { count: omitted })}</p>
                    ) : null}
                    {showActions ? (
                      <div className="-ml-1.5 flex items-center text-muted-foreground">
                        {editable ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("editQuestion")}
                            title={t("editQuestion")}
                            onClick={() => setEditingId(message.id)}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}
                        <CopyButton
                          value={text}
                          label={t("copy")}
                          copiedLabel={t("copied")}
                          iconOnly
                          variant="ghost"
                          className="[&_svg]:size-3.5"
                        />
                        {/* With an error showing, its Retry does the same thing. */}
                        {canRegenerate ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("regenerate")}
                            title={t("regenerate")}
                            onClick={() => void regenerateLast()}
                          >
                            <RefreshCw className="size-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {error ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
              >
                <span>{parseError(error.message)}</span>
                <Button type="button" variant="link" size="sm" onClick={() => void regenerateLast()}>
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
        {deleteFailed ? (
          <p role="alert" className="pb-2 text-xs text-destructive">
            {t("deleteError")}
          </p>
        ) : null}
        {removeFailed ? (
          <p role="alert" className="pb-2 text-xs text-destructive">
            {t("removeReferenceError")}
          </p>
        ) : null}
        {pickerOpen ? <ReferencePicker id={pickerId} results={options} active={activeOption} onPick={pick} /> : null}
        {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: clicking the frame padding only focuses the textarea, which is itself keyboard reachable */}
        <div
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) event.preventDefault();
          }}
          onDrop={(event) => {
            if (!event.dataTransfer.files.length) return;
            event.preventDefault();
            if (ready) addFiles(chat.id, Array.from(event.dataTransfer.files));
          }}
          className={cn(COMPOSER_FRAME, "rounded-xl bg-background p-2 focus-within:border-ring/60 focus-within:bg-background")}
          onClick={(event) => {
            if (event.target === event.currentTarget) textareaRef.current?.focus();
          }}
        >
          <ReferenceChips
            references={references}
            // The server writes the chips just before the reply starts, which would undo a removal made now.
            disabled={submitted}
            onRemove={(reference) => {
              setRemoveFailed(false);
              void detachReference(chat.id, reference).then((saved) => setRemoveFailed(!saved));
            }}
          />
          <PendingFileChips files={pendingFiles} onRemove={(file) => removeFile(chat.id, file)} />
          {pendingFiles.length > 0 ? <p className="px-1 pb-1 text-[11px] text-muted-foreground">{t("filePrivacy")}</p> : null}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={chatFileAccept(uploads)}
            onChange={(event) => {
              addFiles(chat.id, Array.from(event.target.files ?? []));
              // So the same file can be picked again after it is removed.
              event.target.value = "";
            }}
          />
          <textarea
            onPaste={(event) => {
              const pasted = Array.from(event.clipboardData?.files ?? []);
              if (!pasted.length || !ready) return;
              event.preventDefault();
              addFiles(chat.id, pasted);
            }}
            // The panel reads this so Escape closes the list, not the panel.
            data-picker-open={pickerOpen || undefined}
            aria-controls={pickerOpen && options?.length ? pickerId : undefined}
            aria-activedescendant={pickerOpen && options?.length ? `${pickerId}-${activeOption}` : undefined}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            ref={textareaRef}
            rows={1}
            className={cn(COMPOSER_PLAIN_FIELD, "max-h-36 min-h-6 w-full resize-none px-1 py-0.5 focus-visible:outline-none")}
            aria-label={t("placeholder")}
            placeholder={t("placeholder")}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setCaret(event.target.selectionStart);
              setDismissedAt(null);
            }}
            onKeyDown={onKeyDown}
          />
          <div className="flex items-center gap-2 px-1">
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("addReference")}
                title={full ? t("referencesFull", { count: MAX_REFERENCES }) : t("addReference")}
                disabled={!ready || full}
                onClick={startMention}
              >
                <AtSign className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("addFile")}
                title={filesFull ? t("filesFull", { count: MAX_FILES_PER_QUESTION }) : t("addFile")}
                disabled={!ready || filesFull}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip className="size-4" aria-hidden="true" />
              </Button>
              {confirmDelete ? (
                <>
                  <span className="text-xs">{t("deleteConfirm")}</span>
                  <Button type="button" variant="destructive" size="sm" onClick={() => void onDeleteConfirmed()}>
                    {t("delete")}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                    {tc("cancel")}
                  </Button>
                </>
              ) : (
                <>
                  {ready && messages.length > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("deleteChat")}
                      title={t("deleteChat")}
                      // A reply still arriving would save the chat again.
                      disabled={busy}
                      onClick={() => setConfirmDelete(true)}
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
              <Button type="button" variant="secondary" size="icon-sm" aria-label={t("stop")} title={t("stop")} onClick={() => stop()}>
                <Square className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
            <Button
              type="button"
              size="icon-sm"
              className="rounded-full"
              disabled={!input.trim() || busy || !ready || filesWaiting}
              onClick={() => submitText(input)}
              aria-label={busy && submitted ? t("thinking") : t("send")}
              title={t("send")}
            >
              {submitted ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="size-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
