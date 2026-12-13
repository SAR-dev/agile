import { CopyButton } from "@/components/ui/copy-button";

/**
 * A copyable shell snippet. The `$` prompt is decorative and never copied. The text wraps instead of
 * scrolling, so nothing is hidden off-screen, and the copy button is the one focusable control.
 */
export function CommandBlock({
  lines,
  label,
  copyLabel,
  copiedLabel,
  prompt = true,
}: {
  lines: readonly string[];
  /** Names the block for people using a screen reader, and shows above it. */
  label: string;
  copyLabel?: string;
  copiedLabel?: string;
  prompt?: boolean;
}) {
  return (
    <figure className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="flex items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2">
        <span className="min-w-0 text-xs font-medium text-muted-foreground">{label}</span>
        <CopyButton value={lines.join("\n")} label={copyLabel} copiedLabel={copiedLabel} />
      </figcaption>
      <pre className="p-4 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
        {lines.map((line) => (
          <code key={line} className="block">
            {prompt ? (
              <span aria-hidden="true" className="text-muted-foreground select-none">
                ${" "}
              </span>
            ) : null}
            {line}
          </code>
        ))}
      </pre>
    </figure>
  );
}
