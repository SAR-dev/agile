import { CircleCheck, ExternalLink, GitBranch, GitCommitHorizontal, GitPullRequest, type LucideIcon, Rocket, Unlink } from "lucide-react";
import { useTranslations } from "next-intl";
import { SummaryList } from "@/components/disclosure/summary-list";
import { Lozenge } from "@/components/ui/lozenge";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type DevLinkKind = "branch" | "pr" | "mr" | "commit" | "deployment";

export type DevLink = {
  id: string;
  kind: DevLinkKind;
  label: string;
  detail?: string;
  stateLabel?: string;
  /** Lozenge tone for the state badge. */
  stateTone?: "neutral" | "done" | "progress" | "danger";
  href?: string;
  time?: string;
};

const KIND_ICON: Record<DevLinkKind, LucideIcon> = {
  branch: GitBranch,
  pr: GitPullRequest,
  mr: GitPullRequest,
  commit: GitCommitHorizontal,
  deployment: Rocket,
};

type DevLinkItemProps = {
  link: DevLink;
  disabled?: boolean;
  className?: string;
  /** Shows an unlink button; omit for people who cannot edit the ticket. */
  onRemove?: (link: DevLink) => void;
};

/** One branch / PR / commit / deployment row with its state badge (Wave 0). */
function DevLinkItem({ link, disabled, className, onRemove }: DevLinkItemProps) {
  const t = useTranslations("sharedUi.dev");
  const Icon = KIND_ICON[link.kind];
  const content = (
    <>
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{link.label}</span>
        {link.detail ? <span className="block truncate text-xs text-muted-foreground">{link.detail}</span> : null}
      </span>
      {link.stateLabel ? (
        <Lozenge tone={link.stateTone ?? "neutral"} className="shrink-0">
          {link.stateLabel}
        </Lozenge>
      ) : null}
      {link.time ? <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{link.time}</span> : null}
      {link.href ? <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-label={t("open")} /> : null}
    </>
  );
  const classes = cn(
    "flex h-9 items-center gap-2 rounded-md px-2 text-sm",
    link.href && "hover:bg-accent",
    disabled && "opacity-50",
    className,
  );
  const item = link.href ? (
    <a
      data-slot="dev-link-item"
      href={link.href}
      aria-disabled={disabled || undefined}
      className={cn(classes, onRemove && "min-w-0 flex-1")}
    >
      {content}
    </a>
  ) : (
    <div data-slot="dev-link-item" className={cn(classes, onRemove && "min-w-0 flex-1")}>
      {content}
    </div>
  );
  if (!onRemove) return item;
  // Beside the row, not inside it: a button cannot nest in a link.
  return (
    <div className="flex items-center gap-1">
      {item}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onRemove(link)}
        aria-label={t("remove", { label: link.label })}
        title={t("remove", { label: link.label })}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
      >
        <Unlink className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

type DevelopmentPanelProps = {
  links?: DevLink[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  disabled?: boolean;
  className?: string;
  onRemove?: (link: DevLink) => void;
};

/** Grouped development panel for an ticket (Wave 0): empty, loading and error states included. */
function DevelopmentPanel({ links = [], loading, error, onRetry, disabled, className, onRemove }: DevelopmentPanelProps) {
  const t = useTranslations("sharedUi.dev");
  const tc = useTranslations("common");
  return (
    <section data-slot="development-panel" className={cn("flex flex-col gap-1.5 rounded-lg border border-border bg-card p-2", className)}>
      <h3 className="flex items-center gap-1.5 px-1 text-sm font-semibold">
        <CircleCheck className="size-4 text-muted-foreground" aria-hidden="true" /> {t("title")}
      </h3>
      {loading ? (
        <div aria-busy="true" className="flex flex-col gap-1.5 p-1">
          <span className="sr-only">{t("loading")}</span>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> {t("loading")}
          </span>
          <Skeleton className="h-8" />
          <Skeleton className="h-8 w-2/3" />
        </div>
      ) : error ? (
        <div role="alert" className="flex items-center gap-2 px-1 py-2">
          <p className="flex-1 text-sm text-destructive">{error}</p>
          {onRetry ? (
            <button
              type="button"
              disabled={disabled}
              onClick={onRetry}
              className="inline-flex min-h-6 items-center px-1 text-sm font-medium text-primary-strong underline-offset-2 hover:underline disabled:opacity-50"
            >
              {tc("retry")}
            </button>
          ) : null}
        </div>
      ) : links.length === 0 ? (
        <p className="px-1 py-2 text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <SummaryList
          items={links}
          getKey={(link) => link.id}
          // Show by exception: a failing check or deployment is never folded away.
          keepVisible={(link) => link.stateTone === "danger"}
          renderItem={(link) => <DevLinkItem link={link} disabled={disabled} onRemove={onRemove} />}
        />
      )}
    </section>
  );
}

export type { DevelopmentPanelProps, DevLinkItemProps };
export { DevelopmentPanel, DevLinkItem };
