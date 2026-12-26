import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import type { FEEDBACK_KINDS, FEEDBACK_STATUSES } from "@/lib/feedback/schemas";

const STATUS_TONE = { open: "todo", planned: "progress", done: "done", declined: "neutral" } as const;
const KIND_TONE = { bug: "danger", feature: "neutral" } as const;

export function KindBadge({ kind }: { kind: (typeof FEEDBACK_KINDS)[number] }) {
  const t = useTranslations("feedback");
  return <Lozenge tone={KIND_TONE[kind]}>{t(`kind.${kind}`)}</Lozenge>;
}

export function StatusBadge({ status }: { status: (typeof FEEDBACK_STATUSES)[number] }) {
  const t = useTranslations("feedback");
  return <Lozenge tone={STATUS_TONE[status]}>{t(`status.${status}`)}</Lozenge>;
}
