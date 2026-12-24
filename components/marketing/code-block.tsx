import { cn } from "@/lib/utils";

/** Hand-highlighted API sample. Code is the same in every language, so it lives here rather than in messages. */

const C = ({ children }: { children: string }) => <span className="font-semibold text-primary-strong">{children}</span>;
const F = ({ children }: { children: string }) => <span className="text-status-progress-fg">{children}</span>;
const S = ({ children }: { children: string }) => <span className="text-status-done-fg">{children}</span>;
const K = ({ children }: { children: string }) => <span className="text-type-epic">{children}</span>;

const CMD_CURL = "curl";
const CMD_FLAG = "-H";
const CMD_AUTH = '"Authorization: Bearer agt_…"';
const CMD_URL = '"https://agile.example.com/api/v1/workspaces/acme/projects/ENG/tickets?open=1"';

const RESPONSE = [
  ["key", "ENG-42"],
  ["status", "in_progress"],
  ["priority", "high"],
] as const;

export function CodeBlock({ step }: { step: number }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card font-mono text-xs leading-relaxed">
      <pre className={cn("whitespace-pre-wrap break-all p-4 transition-colors", step === 1 && "bg-primary-subtle")}>
        <C>{CMD_CURL}</C> <F>{CMD_FLAG}</F> <S>{CMD_AUTH}</S> {"\\\n  "}
        <S>{CMD_URL}</S>
      </pre>
      <pre className="whitespace-pre-wrap break-all border-t border-border bg-muted p-4">
        {"{\n"}
        {RESPONSE.map(([key, value], i) => (
          <span key={key} className={cn("transition-opacity duration-300", step < i + 2 && "opacity-30")}>
            {"  "}
            <K>{`"${key}"`}</K>: <S>{`"${value}"`}</S>
            {i < RESPONSE.length - 1 ? ",\n" : "\n"}
          </span>
        ))}
        {"}"}
      </pre>
    </div>
  );
}
