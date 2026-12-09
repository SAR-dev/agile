import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { cn } from "@/lib/utils";

type InfoBoxProps = React.ComponentProps<"div">;

/**
 * Muted notice block: hairline border, `bg-muted` fill, `Info` icon and one sentence.
 * Use it for read-only banners, scope notes and inline explanations so every screen
 * renders the same box instead of re-declaring it.
 */
function InfoBox({ className, children, ...props }: InfoBoxProps) {
  return (
    <div
      data-slot="info-box"
      role="status"
      className={cn("flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-muted-foreground", className)}
      {...props}
    >
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** The standard notice on owner-only settings screens, shown to members. */
function ReadOnlyNotice() {
  const t = useTranslations("common");
  return <InfoBox>{t("readOnlyNotice")}</InfoBox>;
}

export { InfoBox, ReadOnlyNotice };
