/**
 * Decorative mini-graphics for the featured cards in the Features section.
 * Pure token-class blocks (status bars, skeleton lines): the surrounding copy
 * carries the meaning, so each graphic is `aria-hidden`.
 */

/** Mini kanban columns with status bars and card blocks. */
export function BoardGraphic() {
  const columns = [
    { bar: "bg-status-todo-bar", cards: ["w-full", "w-4/5", "w-2/3"] },
    { bar: "bg-status-progress-bar", cards: ["w-3/4", "w-full"] },
    { bar: "bg-status-done-bar", cards: ["w-2/3", "w-3/4", "w-1/2"] },
  ];
  return (
    <div aria-hidden="true" className="flex h-28 gap-2 rounded-lg border border-border bg-muted p-3">
      {columns.map((col) => (
        <div key={col.bar} className="flex flex-1 flex-col gap-2 rounded-md border border-border bg-card p-2">
          <span className={`h-1.5 w-8 rounded-full ${col.bar}`} />
          {col.cards.map((card) => (
            <span key={card} className={`h-4 rounded bg-secondary ${card}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Backlog rows over a sprint progress bar. */
export function SprintGraphic() {
  const rows = [
    { dot: "bg-status-progress-bar", line: "w-3/4", chip: "w-10" },
    { dot: "bg-status-todo-bar", line: "w-1/2", chip: "w-8" },
    { dot: "bg-status-done-bar", line: "w-2/3", chip: "w-12" },
  ];
  return (
    <div aria-hidden="true" className="flex h-28 flex-col gap-2.5 rounded-lg border border-border bg-muted p-3">
      {rows.map((row) => (
        <div key={row.line} className="flex items-center gap-2">
          <span className={`size-2 shrink-0 rounded-full ${row.dot}`} />
          <span className={`h-2 rounded-full bg-border ${row.line}`} />
          <span className={`ml-auto h-4 shrink-0 rounded-full border border-border bg-card ${row.chip}`} />
        </div>
      ))}
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="h-2 overflow-hidden rounded-full bg-border">
          <div className="h-full w-2/3 rounded-full bg-primary" />
        </div>
        <div className="flex gap-2">
          <span className="h-1.5 w-1/4 rounded-full bg-secondary" />
          <span className="h-1.5 w-1/3 rounded-full bg-secondary" />
        </div>
      </div>
    </div>
  );
}

/** Page tree beside a document sketch. */
export function WikiGraphic() {
  const tree = ["w-full", "ml-3 w-4/5", "ml-6 w-3/5", "ml-3 w-2/3"];
  const lines = ["w-full", "w-5/6", "w-2/3", "w-3/4"];
  return (
    <div aria-hidden="true" className="flex h-28 gap-3 rounded-lg border border-border bg-muted p-3">
      <div className="flex w-1/3 flex-col gap-2 pt-1">
        {tree.map((line) => (
          <span key={line} className={`h-2 rounded-full bg-border ${line}`} />
        ))}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 rounded-md border border-border bg-card p-2.5">
        <span className="h-2.5 w-1/2 rounded-full bg-primary-subtle" />
        {lines.map((line) => (
          <span key={line} className={`h-2 rounded-full bg-secondary ${line}`} />
        ))}
      </div>
    </div>
  );
}

/** Search query bar over result rows. */
export function SearchGraphic() {
  const rows = [
    { square: "bg-primary-subtle", line: "w-4/5" },
    { square: "border border-border bg-card", line: "w-3/5" },
    { square: "border border-border bg-card", line: "w-2/3" },
  ];
  return (
    <div aria-hidden="true" className="flex h-28 flex-col gap-2 rounded-lg border border-border bg-muted p-3">
      <div className="flex h-7 items-center gap-2 rounded-md border border-border bg-card px-2.5">
        <span className="size-2.5 shrink-0 rounded-full bg-primary" />
        <span className="h-2 w-1/2 rounded-full bg-secondary" />
        <span className="ml-auto h-3.5 w-8 shrink-0 rounded bg-primary-subtle" />
      </div>
      {rows.map((row) => (
        <div key={row.line} className="flex items-center gap-2">
          <span className={`size-4 shrink-0 rounded ${row.square}`} />
          <span className={`h-2 rounded-full bg-border ${row.line}`} />
        </div>
      ))}
    </div>
  );
}
