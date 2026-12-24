"use client";

import { MediaPlayer, MediaProvider } from "@vidstack/react";
import { DefaultAudioLayout, defaultLayoutIcons } from "@vidstack/react/player/layouts/default";
import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/audio.css";
import { Download, FileAudio } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Audio chrome shared by the editor node view and the /showcase demos: a
 * Vidstack audio player (seek, volume, speed) with a download link beneath it.
 * When the browser cannot play the file, or it cannot be loaded, the player is
 * replaced by a message that keeps the download link as the way out.
 */
export function AudioBlock({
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
    setUnsupported(Boolean(mimeType) && document.createElement("audio").canPlayType(mimeType ?? "") === "");
  }, [mimeType]);

  // Same dead-source check as the video block: a missing file never fires an error event.
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const audio = figureRef.current?.querySelector("audio");
      if (audio && audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) setFailedSrc(src);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [src]);

  // Attachment URLs carry no extension, so the declared type selects the provider; the browser sniffs the rest.
  const source = React.useMemo(() => ({ src, type: (mimeType || "audio/mpeg") as "audio/mpeg" }), [src, mimeType]);

  const failed = failedSrc === src;
  return (
    <figure ref={figureRef} data-slot="audio-block" className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      {unsupported || failed ? (
        <div
          data-slot="audio-fallback"
          className="flex h-20 w-full flex-col items-center justify-center gap-1 bg-muted/40 px-4 text-center"
        >
          <FileAudio className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{unsupported ? t("audioUnsupported") : t("audioFailed")}</p>
        </div>
      ) : (
        <MediaPlayer
          data-slot="audio-player"
          title={t("audioAria")}
          src={source}
          viewType="audio"
          streamType="on-demand"
          load="eager"
          preload="metadata"
          onError={() => setFailedSrc(src)}
          className="vds-theme w-full"
        >
          <MediaProvider />
          <DefaultAudioLayout icons={defaultLayoutIcons} />
        </MediaPlayer>
      )}
      <figcaption className="flex flex-wrap items-center gap-2 px-3 py-2">
        <a
          href={downloadUrl}
          download
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-strong underline-offset-4 hover:underline"
        >
          <Download className="size-4" aria-hidden="true" /> {t("audioDownload")}
        </a>
        {onRemove ? (
          <Button type="button" variant="secondary" size="sm" className="ml-auto" onClick={onRemove}>
            {t("audioRemove")}
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}
