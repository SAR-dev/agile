"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import type { CreatableType } from "./roadmap-filters";

type Props = {
  types: CreatableType[];
  /** Resolves to false when creating failed, so the typed title is kept. */
  onCreate: (title: string, type: string) => Promise<boolean>;
  onClose: () => void;
};

/** One-line title field shown as a tree row: Enter creates, Escape closes. */
export function RoadmapComposer({ types, onCreate, onClose }: Props) {
  const t = useTranslations("roadmap");
  const [title, setTitle] = React.useState("");
  const [type, setType] = React.useState(types[0]?.key ?? "");
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => inputRef.current?.focus(), []);

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    if (await onCreate(trimmed, type)) setTitle("");
    setBusy(false);
    inputRef.current?.focus();
  };

  return (
    <div className="flex h-full min-w-0 flex-1 items-center gap-1">
      {types.length > 1 ? (
        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          aria-label={t("filterType")}
          className="h-7 shrink-0 rounded-md border border-border bg-card text-xs"
        >
          {types.map((option) => (
            <option key={option.key} value={option.key}>
              {option.name}
            </option>
          ))}
        </select>
      ) : null}
      <input
        ref={inputRef}
        value={title}
        maxLength={255}
        readOnly={busy}
        aria-label={t("newTitle")}
        placeholder={t("newTitle")}
        className="h-7 min-w-0 flex-1 rounded-md border border-border bg-card px-2 text-xs font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          // Enter during IME composition confirms the conversion, not the title.
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter") void submit();
          else if (event.key === "Escape") onClose();
        }}
        onBlur={(event) => {
          if (!title.trim() && !event.currentTarget.parentElement?.contains(event.relatedTarget)) onClose();
        }}
      />
    </div>
  );
}
