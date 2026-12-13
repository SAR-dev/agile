import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type InfoBoxProps = React.ComponentProps<"div">;

/**
 * Muted notice block (Alert `info` variant): hairline border, `bg-muted`
 * fill, `Info` icon and one sentence. Use for read-only banners, scope
 * notes and inline explanations so every screen renders the same box.
 */
function InfoBox({ className, children, ...props }: InfoBoxProps) {
  return (
    <Alert data-slot="info-box" variant="info" role="status" className={cn("text-muted-foreground", className)} {...props}>
      <Info aria-hidden="true" />
      <span>{children}</span>
    </Alert>
  );
}

/** The standard notice on owner-only settings screens, shown to members. */
function ReadOnlyNotice() {
  const t = useTranslations("common");
  return <InfoBox>{t("readOnlyNotice")}</InfoBox>;
}

export { InfoBox, ReadOnlyNotice };
