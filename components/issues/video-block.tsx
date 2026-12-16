"use client";

import { MediaPlayer, MediaProvider } from "@vidstack/react";
import { DefaultVideoLayout, defaultLayoutIcons } from "@vidstack/react/player/layouts/default";
import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";
import { Download, FileVideo } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Video chrome shared by the editor node view and the /showcase demos: a
 * Vidstack player (seek, volume, speed, full screen, picture-in-picture) with a
 * download link beneath it. When the browser cannot play the file, or the file
 * cannot be loaded, the player is replaced by a message that keeps the
 * download link as the way out.
 */
export function VideoBlock({
  src,
  downloadUrl,
  mimeType,
  onRemove,
  className,
}: {
  /** Attachment download URL the player streams from. */
  src: string;
  /** Same file served as a download. */
  downloadUrl: string;
  /** Declared type when known: a type the browser cannot play skips loading the file. */
  mimeType?: string;
  /** Shown as a Remove button when an editing surface supplies it. */
  onRemove?: () => void;
  className?: string;
}) {
  const t = useTranslations("editor");
  const figureRef = React.useRef<HTMLElement>(null);
  // Failure is remembered per source, so a new file gets a fresh player without an effect.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const [unsupported, setUnsupported] = React.useState(false);

  React.useEffect(() => {
    setUnsupported(Boolean(mimeType) && document.createElement("video").canPlayType(mimeType ?? "") === "");
  }, [mimeType]);

  // A missing or unreachable file leaves the media element in NO_SOURCE without
  // firing an error event (Chromium aborts the load), so check once after mount.
  // Still-loading sources report LOADING, never NO_SOURCE, so a slow network is safe.
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const video = figureRef.current?.querySelector("video");
      if (video && video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) setFailedSrc(src);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [src]);

  // Attachment URLs carry no file extension, so Vidstack cannot infer a provider from the path.
  // Any `video/*` type selects its video provider, and the browser sniffs the real format from
  // the response, so an unknown type falls back to a generic one instead of failing to load.
  const source = React.useMemo(() => ({ src, type: (mimeType || "video/mp4") as "video/mp4" }), [src, mimeType]);

  const failed = failedSrc === src;
  return (
    <figure ref={figureRef} data-slot="video-block" className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      {unsupported || failed ? (
        <div
          data-slot="video-fallback"
          className="flex h-32 w-full flex-col items-center justify-center gap-2 bg-muted/40 px-4 text-center"
        >
          <FileVideo className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{unsupported ? t("videoUnsupported") : t("videoFailed")}</p>
        </div>
      ) : (
        <MediaPlayer
          data-slot="video-player"
          title={t("videoAria")}
          src={source}
          viewType="video"
          streamType="on-demand"
          load="eager"
          preload="metadata"
          playsInline
          aspectRatio="16/9"
          onError={() => setFailedSrc(src)}
          className="vds-theme max-h-96 w-full bg-black"
        >
          <MediaProvider />
          <DefaultVideoLayout icons={defaultLayoutIcons} />
        </MediaPlayer>
      )}
      <figcaption className="flex flex-wrap items-center gap-2 px-3 py-2">
        <a
          href={downloadUrl}
          download
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-strong underline-offset-4 hover:underline"
        >
          <Download className="size-4" aria-hidden="true" /> {t("videoDownload")}
        </a>
        {onRemove ? (
          <Button type="button" variant="secondary" size="sm" className="ml-auto" onClick={onRemove}>
            {t("videoRemove")}
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}
