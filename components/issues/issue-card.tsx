import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

type IssueCardProps = {
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeColor?: string;
  typeName?: string;
  priority: Priority;
  points?: number | null;
  epic?: string | null;
  assignee?: { id: string; name: string; avatarUrl?: string | null } | null;
  blocked?: boolean;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
};

/** Board card (~68px): title (max 2 lines), then type dot, key, epic, priority, points, assignee. */
function IssueCard({
  projectKey,
  number,
  title,
  type,
  typeColor,
  typeName,
  priority,
  points,
  epic,
  assignee,
  blocked,
  selected,
  onClick,
  className,
}: IssueCardProps) {
  const t = useTranslations("issues");
  return (
    <article
      data-slot="issue-card"
      data-selected={selected || undefined}
      className={cn(
        "flex min-h-[68px] flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2.5 transition-colors hover:border-border-strong data-[selected]:border-primary data-[selected]:ring-2 data-[selected]:ring-ring/20",
        onClick && "cursor-pointer",
        className,
      )}
      onClick={onClick}
      onKeyDown={onClick ? (e) => (e.key === "Enter" || e.key === " ") && onClick() : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <p className="line-clamp-2 text-sm">{title}</p>
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TypeDot type={type} color={typeColor} label={typeName} />
          <IssueKey projectKey={projectKey} number={number} />
          {epic ? (
            <Lozenge className="min-w-0">
              <span className="min-w-0 truncate">{epic}</span>
            </Lozenge>
          ) : null}
          {blocked ? <Lozenge tone="danger">{t("blocked")}</Lozenge> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <PriorityIcon priority={priority} />
          {points != null ? <span className="text-[11px] text-muted-foreground">{points}</span> : null}
          {assignee ? <UserAvatar id={assignee.id} name={assignee.name} src={assignee.avatarUrl} className="size-[22px]" /> : null}
        </div>
      </div>
    </article>
  );
}

export { IssueCard };
