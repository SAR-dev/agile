"use client";

import { useTranslations } from "next-intl";
import type * as React from "react";
import type { BuilderOption } from "@/components/automations/action-row";
import { PlaceholderField } from "@/components/automations/placeholder-field";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEFAULT_LINK, decodeParams, encodeParams, type ParamActionType } from "@/lib/automations/action-params";

/** Radix Select has no empty value, so "not set" needs a stand-in. */
const UNSET = "__unset";

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <span className={wide ? "grid gap-1 sm:col-span-2" : "grid content-start gap-1"}>
      <span aria-hidden="true" className="text-xs text-muted-foreground">
        {label}
      </span>
      {children}
    </span>
  );
}

/** The settings of an action that needs more than one value. */
export function ActionParamsFields({
  type,
  value,
  options = {},
  disabled,
  onChange,
}: {
  type: ParamActionType;
  value: string;
  options?: Record<string, BuilderOption[]>;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("sharedUi.condition");
  const params = decodeParams(value);
  const set = (key: string, next: unknown) => onChange(encodeParams(type, { ...params, [key]: next }));
  const text = (key: string) => String(params[key] ?? "");

  const select = (key: string, label: string, settings: { fallback?: string; optional?: boolean } = {}) => {
    const current = text(key) || settings.fallback || "";
    const list = (options[key] ?? []).filter((option) => !option.hidden || option.value === current);
    // A stored value that is no longer offered stays visible.
    const shown = !current || list.some((option) => option.value === current) ? list : [...list, { value: current, label: current }];
    return (
      <Field label={label}>
        <Select value={current || undefined} onValueChange={(next) => set(key, next === UNSET ? "" : next)} disabled={disabled}>
          <SelectTrigger aria-label={label}>
            <SelectValue placeholder={label} />
          </SelectTrigger>
          <SelectContent>
            {settings.optional ? <SelectItem value={UNSET}>{t("notSet")}</SelectItem> : null}
            {shown.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    );
  };

  const input = (key: string, label: string, settings: { multiline?: boolean; maxLength: number }) => (
    <Field label={label} wide={settings.multiline}>
      <PlaceholderField
        label={label}
        value={text(key)}
        multiline={settings.multiline}
        maxLength={settings.maxLength}
        disabled={disabled}
        onChange={(next) => set(key, next)}
      />
    </Field>
  );

  return (
    <div className="col-span-full grid gap-2 border-l-2 border-border pl-3 sm:grid-cols-2">
      {type === "create_ticket" ? (
        <>
          {select("ticketType", t("ticketType"))}
          {input("title", t("ticketTitle"), { maxLength: 255 })}
          {select("priority", t("priority"), { optional: true })}
          {select("assigneeId", t("assignee"), { optional: true })}
          {input("description", t("description"), { multiline: true, maxLength: 20000 })}
          <span className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox
              aria-label={t("asSubtask")}
              checked={params.asSubtask === true}
              disabled={disabled}
              onCheckedChange={(checked) => set("asSubtask", checked === true)}
            />
            <span aria-hidden="true">{t("asSubtask")}</span>
          </span>
        </>
      ) : null}
      {type === "notify" ? (
        <>
          {select("to", t("recipient"))}
          {input("message", t("message"), { multiline: true, maxLength: 2000 })}
        </>
      ) : null}
      {type === "send_chat_message" ? (
        <>
          {select("subscriptionId", t("chatChannel"))}
          {input("message", t("message"), { multiline: true, maxLength: 2000 })}
          {options.subscriptionId?.length ? null : <p className="text-xs text-muted-foreground sm:col-span-2">{t("noChatChannels")}</p>}
        </>
      ) : null}
      {type === "link_ticket" ? (
        <>
          {select("source", t("linkSource"), { fallback: DEFAULT_LINK.source })}
          {select("relation", t("linkRelation"), { fallback: DEFAULT_LINK.relation })}
          <Field label={t("linkTarget")}>
            <Input
              aria-label={t("linkTarget")}
              value={text("targetKey")}
              placeholder="KEY-1"
              disabled={disabled}
              onChange={(event) => set("targetKey", event.target.value.trim().toUpperCase())}
            />
          </Field>
        </>
      ) : null}
    </div>
  );
}
