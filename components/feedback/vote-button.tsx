"use client";

import { ChevronUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { voteFeedbackPostAction } from "@/app/actions/feedback";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import { cn } from "@/lib/utils";

export function VoteButton({ postId, title, votes, voted }: { postId: string; title: string; votes: number; voted: boolean }) {
  const t = useTranslations("feedback");
  const router = useRouter();
  const { pending, run } = useActionFeedback();
  const [state, setState] = React.useState({ votes, voted });
  // A refresh brings newer counts from the server.
  React.useEffect(() => setState({ votes, voted }), [votes, voted]);

  return (
    <button
      type="button"
      aria-pressed={state.voted}
      aria-label={t("voteNamed", { action: state.voted ? t("unvote") : t("vote"), title, count: state.votes })}
      disabled={pending}
      onClick={() =>
        void run(() => voteFeedbackPostAction({ postId, voted: !state.voted }), {
          onSuccess: (data) => {
            setState(data);
            router.refresh();
          },
        })
      }
      className={cn(
        "flex h-13 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-card text-xs font-medium tabular-nums transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none disabled:opacity-60",
        state.voted && "border-primary bg-primary-subtle text-primary-strong hover:bg-primary-subtle",
      )}
    >
      <ChevronUp aria-hidden="true" className="size-4" />
      {state.votes}
    </button>
  );
}
