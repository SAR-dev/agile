/** Hand-highlighted API sample. Code is the same in every language, so it lives here rather than in messages. */

const C = ({ children }: { children: string }) => <span className="font-semibold text-primary-strong">{children}</span>;
const F = ({ children }: { children: string }) => <span className="text-status-progress-fg">{children}</span>;
const S = ({ children }: { children: string }) => <span className="text-status-done-fg">{children}</span>;
const K = ({ children }: { children: string }) => <span className="text-type-epic">{children}</span>;

const RESPONSE = [
  ["key", "ENG-42"],
  ["status", "in_progress"],
  ["priority", "high"],
] as const;

export function CodeBlock() {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card font-mono text-xs leading-relaxed">
      <pre className="whitespace-pre-wrap break-all p-4">
        <C>curl</C> <F>-H</F> <S>"Authorization: Bearer agt_…"</S> {"\\\n  "}
        <S>"https://agile.example.com/api/v1/workspaces/acme/projects/ENG/issues?open=1"</S>
      </pre>
      <pre className="whitespace-pre-wrap break-all border-t border-border bg-muted p-4">
        {"{\n"}
        {RESPONSE.map(([key, value], i) => (
          <span key={key}>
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
