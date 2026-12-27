"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { welcomeKey } from "@/lib/ai/welcome";
import { useProjectChat } from "./project-chat-provider";

type Props = {
  /** What the chat invites questions about. */
  hint: "page" | "project" | "general";
  /** The name of the first attached item, and how many there are. */
  name: string;
  attached: number;
  sampleTicketKey: string | null;
  disabled: boolean;
  onAsk: (question: string) => void;
};

/** A chat with no messages yet: a greeting and questions to try. */
export function ProjectChatEmpty({ hint, name, attached, sampleTicketKey, disabled, onAsk }: Props) {
  const t = useTranslations("projectChat");
  const { chat, projectKey } = useProjectChat();
  const projectSuggestions = projectKey
    ? [
        sampleTicketKey ? t("suggestions.summarizeTicket", { key: sampleTicketKey }) : t("suggestions.summarize"),
        t("suggestions.atRisk"),
        t("suggestions.overloaded"),
        t("suggestions.status"),
      ]
    : [];
  // With something attached, the questions are about that rather than the whole project.
  const suggestions = attached
    ? [
        t("suggestions.summarizeThis"),
        t(hint === "page" ? "suggestions.openQuestions" : "suggestions.blocking"),
        t("suggestions.actionItems"),
      ]
    : projectSuggestions;

  return (
    <div className="px-4 py-6 sm:px-5">
      <p className="text-base font-medium">
        {projectKey || attached
          ? t(`welcome.${welcomeKey({ now: new Date(), seed: chat.id, attached })}`, {
              project: projectKey ?? "",
              name,
              count: attached,
            })
          : t("welcomeGeneral")}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(({ page: "emptyPage", project: "empty", general: "emptyGeneral" } as const)[hint])}
      </p>
      {suggestions.length > 0 ? (
        <>
          <p className="mt-5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("suggestionsLabel")}</p>
          <div className="mt-2 flex flex-col gap-2">
            {suggestions.map((suggestion) => (
              <Button
                key={suggestion}
                type="button"
                variant="secondary"
                className="h-auto justify-start px-3 py-2 whitespace-normal"
                onClick={() => onAsk(suggestion)}
                disabled={disabled}
              >
                {suggestion}
              </Button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
