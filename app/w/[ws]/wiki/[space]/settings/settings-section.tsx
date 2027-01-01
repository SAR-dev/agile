import type * as React from "react";
import { cn } from "@/lib/utils";

type SettingsSectionProps = {
  id: string;
  title: string;
  /** One action for the whole section, aligned with the title (Invite, Create template). */
  action?: React.ReactNode;
  tone?: "default" | "danger";
  /** No padding around the content, for lists and tables that draw their own rows. */
  flush?: boolean;
  children: React.ReactNode;
};

/**
 * One block of the space settings page. Every section shares the same frame: a heading row
 * (title left, its one action right) over the content, so the page scans as a list of
 * clearly separated settings instead of a mix of cards, loose forms and small captions.
 */
export function SettingsSection({ id, title, action, tone = "default", flush = false, children }: SettingsSectionProps) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn("max-w-2xl overflow-hidden rounded-lg border bg-card", tone === "danger" ? "border-destructive/40" : "border-border")}
    >
      <div
        className={cn(
          "flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-4 py-2",
          tone === "danger" ? "border-destructive/30" : "border-border",
        )}
      >
        <h2 id={`${id}-title`} className={cn("text-base font-semibold", tone === "danger" && "text-destructive")}>
          {title}
        </h2>
        {action ? <div className="flex items-center gap-2">{action}</div> : null}
      </div>
      <div className={cn(!flush && "p-4")}>{children}</div>
    </section>
  );
}
