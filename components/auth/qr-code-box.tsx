import Image from "next/image";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { CopyButton } from "@/components/ui/copy-button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const QR_SIZE = 160;

/** "ABCDEFGHIJKLMNOP" -> "ABCD EFGH IJKL MNOP" for easier manual entry. */
function groupSecret(secret: string) {
  return secret.match(/.{1,4}/g)?.join(" ") ?? secret;
}

/**
 * White box (scanners need contrast) for the authenticator QR code, with the setup key underneath for manual entry.
 * The QR image is generated on the server: pass it as `src` (data URL, rendered unoptimized) or as inline SVG `children`.
 * With neither, a skeleton shows while it loads. `secret` is only ever shown during setup; do not log it.
 */
function QrCodeBox({
  src,
  alt,
  secret,
  children,
  className,
}: {
  src?: string;
  alt?: string;
  secret?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations("account");
  const label = alt ?? t("qrAlt");
  return (
    <div data-slot="qr-code-box" className={cn("flex flex-col items-center gap-3", className)}>
      <div className="flex size-[176px] items-center justify-center rounded-lg border border-border bg-white text-black p-2">
        {src ? (
          <Image src={src} alt={label} width={QR_SIZE} height={QR_SIZE} unoptimized className="size-full" />
        ) : children ? (
          <div role="img" aria-label={label} className="size-full text-foreground [&_svg]:size-full">
            {children}
          </div>
        ) : (
          <Skeleton className="size-full" />
        )}
      </div>
      {secret ? (
        <div className="flex w-full flex-col gap-1.5">
          <p className="text-center text-xs text-muted-foreground">{t("cantScan")}</p>
          <div className="flex items-center gap-2">
            <code className="flex h-8 min-w-0 flex-1 items-center justify-center rounded-lg border border-border bg-muted px-2.5 font-mono text-xs break-all">
              {groupSecret(secret)}
            </code>
            <CopyButton value={secret} label={t("copySetupKey")} iconOnly />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export { QrCodeBox };
