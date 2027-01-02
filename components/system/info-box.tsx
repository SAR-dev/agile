import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type InfoBoxProps = React.ComponentProps<"div">;

/**
 * Muted notice block (Alert `info` variant): hairline border, `bg-muted`
 * fill, `Info` icon and one sentence. Use for read-only banners, scope
 * notes and inline explanations so every screen renders the same box.
 */
function InfoBox({ className, children, ...props }: InfoBoxProps) {
  return (
    <Alert data-slot="info-box" variant="info" className={cn("text-muted-foreground", className)} {...props}>
      <Info aria-hidden="true" />
      <div className="flex flex-col gap-0.5">{children}</div>
    </Alert>
  );
}

/** Contextual translations in `common` explaining why a screen is read-only. */
export type ReadOnlyReasonKey =
  | "readOnlyNotice"
  | "readOnlyReasonGeneral"
  | "readOnlyReasonMembers"
  | "readOnlyReasonInvites"
  | "readOnlyReasonAutomations"
  | "readOnlyReasonAutomationLead"
  | "readOnlyReasonTokens"
  | "readOnlyReasonStorage"
  | "readOnlyReasonTypes"
  | "readOnlyReasonPlaces"
  | "readOnlyReasonWorkflows"
  | "readOnlyReasonStatuses"
  | "readOnlyReasonWebhooks"
  | "readOnlyReasonAi"
  | "readOnlyReasonComments";

/**
 * The alert shown on read-only screens: states who the viewer is and which
 * role can make changes, so the reason is clear for this specific user.
 */
function ReadOnlyNotice({ reasonKey = "readOnlyNotice", className }: { reasonKey?: ReadOnlyReasonKey; className?: string }) {
  const t = useTranslations("common");
  return (
    <InfoBox className={className} data-slot="read-only-notice">
      <AlertTitle>{t("readOnlyTitle")}</AlertTitle>
      <AlertDescription>{t(reasonKey)}</AlertDescription>
    </InfoBox>
  );
}

export { InfoBox, ReadOnlyNotice };
