import { File, FileArchive, FileImage, FileText, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

export type LargestFile = {
  id: string;
  name: string;
  location: string;
  owner: string;
  changed: string;
  size: string;
  kind: "document" | "image" | "archive" | "other";
};

const SAMPLE_FILES: readonly LargestFile[] = [
  {
    id: "f1",
    name: "onboarding-handbook.pdf",
    location: "Wiki / People",
    owner: "Ana Novak",
    changed: "3 days ago",
    size: "24.8 MB",
    kind: "document",
  },
  {
    id: "f2",
    name: "design-export.sketch",
    location: "Wiki / Design",
    owner: "Mira Patel",
    changed: "1 week ago",
    size: "18.2 MB",
    kind: "image",
  },
  {
    id: "f3",
    name: "q3-financials.xlsx",
    location: "Ticket ENG-204",
    owner: "Rafi Sayed",
    changed: "2 weeks ago",
    size: "12.6 MB",
    kind: "document",
  },
  {
    id: "f4",
    name: "customer-call.mp3",
    location: "Ticket ENG-188",
    owner: "Kenji Tanaka",
    changed: "3 weeks ago",
    size: "9.4 MB",
    kind: "other",
  },
  {
    id: "f5",
    name: "release-assets.zip",
    location: "Wiki / Releases",
    owner: "Noor Ali",
    changed: "1 month ago",
    size: "7.1 MB",
    kind: "archive",
  },
];

const KIND_ICONS: Record<LargestFile["kind"], LucideIcon> = {
  document: FileText,
  image: FileImage,
  archive: FileArchive,
  other: File,
};

/** Top attachments by size, shown in Settings > Storage. */
export function LargestFilesList({ files = SAMPLE_FILES }: { files?: readonly LargestFile[] }) {
  const t = useTranslations("workspace");
  return (
    <div data-slot="largest-files-list" className="rounded-lg border border-border bg-card p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">{t("largestFiles")}</h3>
        <span className="text-xs text-muted-foreground">{t("topCount", { count: files.length })}</span>
      </div>
      <ul>
        {files.map((file) => {
          const Icon = KIND_ICONS[file.kind];
          return (
            <li key={file.id} className="flex items-center gap-2 border-b border-border/70 py-1.5 last:border-0">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{file.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {file.location} · {file.owner} · {file.changed}
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{file.size}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
