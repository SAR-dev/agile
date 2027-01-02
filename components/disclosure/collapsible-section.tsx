"use client";

import { ChevronRight, type LucideIcon, Plus } from "lucide-react";
import { Collapsible } from "radix-ui";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** In a compact group, an empty folded section shrinks to one "add" pill. */
const CompactSections = React.createContext(false);

type CollapsibleSectionProps = {
  icon?: LucideIcon;
  title: string;
  /** Shown next to the title when there is something to count. */
  count?: number;
  /** One-line preview while folded. */
  summary?: React.ReactNode;
  /** Open from the start, and opens itself the first time values appear. */
  hasValues?: boolean;
  /**
   * Opens a folded section each time this turns true (for example while files are being dropped on the page),
   * even when the section already had values. It never closes the section.
   */
  openWhen?: boolean;
  defaultOpen?: boolean;
  /** The viewer may add here; an empty section with no add right is hidden entirely. */
  canEdit?: boolean;
  /** Right-aligned header content (key state, total…). */
  meta?: React.ReactNode;
  /** Notified whenever the section opens or folds (including the automatic open). */
  onOpenChange?: (open: boolean) => void;
  /**
   * Gives the section a `+` in its header, and a quiet add row while it is empty. The body is a function
   * that renders its form inside `data-add-form` only while `adding`.
   */
  addLabel?: string;
  /**
   * The body. A function receives the current open state, so a body that is kept mounted while folded
   * can hold back work (a first search, a fetch) until the person actually opens the section.
   */
  children: React.ReactNode | ((open: boolean, adding: boolean, close: () => void) => React.ReactNode);
  className?: string;
  bodyClassName?: string;
};

/**
 * One section of a details list, folded by default. The header is the only tap
 * target; the body stays mounted while folded (`forceMount` + `hidden`) so a
 * half-typed form is never lost. It opens when values appear, and never closes
 * itself afterwards - the person can fold it by hand. Nothing is persisted.
 */
export function CollapsibleSection({
  icon: Icon,
  title,
  count,
  summary,
  hasValues = false,
  openWhen = false,
  defaultOpen = false,
  canEdit = true,
  meta,
  addLabel,
  onOpenChange,
  children,
  className,
  bodyClassName,
}: CollapsibleSectionProps) {
  const bodyId = React.useId();
  const compact = React.useContext(CompactSections);
  const [open, setOpenState] = React.useState(hasValues || defaultOpen);
  const setOpen = React.useCallback(
    (next: boolean) => {
      setOpenState(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const hadValues = React.useRef(hasValues);
  const hadOpenWhen = React.useRef(openWhen);
  React.useEffect(() => {
    if ((hasValues && !hadValues.current) || (openWhen && !hadOpenWhen.current)) setOpen(true);
    hadValues.current = hasValues;
    hadOpenWhen.current = openWhen;
  }, [hasValues, openWhen, setOpen]);

  const [adding, setAdding] = React.useState(false);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const addRef = React.useRef<HTMLButtonElement>(null);
  const focusForm = React.useCallback(() => {
    bodyRef.current?.querySelector<HTMLElement>("[data-add-form] :is(input, textarea, button)")?.focus();
  }, []);
  React.useEffect(() => {
    if (adding) focusForm();
  }, [adding, focusForm]);
  const startAdding = () => {
    setOpen(true);
    if (adding) window.requestAnimationFrame(focusForm);
    else setAdding(true);
  };
  const close = () => {
    setAdding(false);
    addRef.current?.focus();
  };

  if (!hasValues && !canEdit) return null;
  const canAdd = canEdit && addLabel !== undefined;

  if (compact && canAdd && !hasValues && !open && !adding) {
    return (
      <div data-slot="collapsible-section" className="order-last">
        <Button ref={addRef} type="button" variant="secondary" size="sm" aria-label={addLabel} title={addLabel} onClick={startAdding}>
          {Icon ? <Icon aria-hidden="true" className="size-4" /> : <Plus aria-hidden="true" className="size-4" />}
          {title}
        </Button>
      </div>
    );
  }

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} asChild>
      <div data-slot="collapsible-section" className={cn("min-w-0", compact && "basis-full border-b border-border", className)}>
        <div className="flex h-8 items-center gap-1 rounded-md hover:bg-accent/60">
          <Collapsible.Trigger asChild>
            <button
              type="button"
              aria-controls={bodyId}
              className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <ChevronRight
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                  open && "rotate-90",
                )}
              />
              {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : null}
              <span className="shrink-0 text-sm font-medium">{title}</span>
              {count !== undefined ? <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{count}</span> : null}
              {!open && summary ? <span className="min-w-0 truncate text-xs text-muted-foreground">{summary}</span> : null}
              <span className="flex-1" />
              {meta ? <span className="shrink-0 text-xs text-muted-foreground">{meta}</span> : null}
            </button>
          </Collapsible.Trigger>
          {canAdd ? (
            <Button ref={addRef} type="button" variant="ghost" size="icon-sm" aria-label={addLabel} onClick={startAdding}>
              <Plus aria-hidden="true" className="size-4" />
            </Button>
          ) : null}
        </div>
        <Collapsible.Content id={bodyId} forceMount hidden={!open} className={cn("min-w-0 pt-1 pr-1 pb-3 pl-7", bodyClassName)}>
          {/* Escape closes the add form, unless a field or popup inside already used the key. */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: keyboard shortcut for the fields inside */}
          <div
            ref={bodyRef}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
              if (adding && (event.target as Element).closest("[data-add-form]")) close();
            }}
          >
            {typeof children === "function" ? children(open, adding, close) : children}
            {canAdd && !adding && !hasValues ? (
              <button
                type="button"
                onClick={startAdding}
                className="flex h-8 w-full items-center gap-2 rounded-md px-1 text-left text-sm text-muted-foreground outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <Plus aria-hidden="true" className="size-4" />
                {addLabel}
              </button>
            ) : null}
          </div>
        </Collapsible.Content>
      </div>
    </Collapsible.Root>
  );
}

/** The sections as one divided list - the compact details-block look. `compact` also collapses empty ones into pills. */
export function CollapsibleSectionGroup({
  children,
  className,
  compact = false,
}: {
  children: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <CompactSections.Provider value={compact}>
      <div
        className={cn(
          compact ? "flex flex-wrap gap-1.5 empty:hidden" : "flex flex-col divide-y divide-border border-y border-border empty:hidden",
          className,
        )}
      >
        {children}
      </div>
    </CompactSections.Provider>
  );
}
