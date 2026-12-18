"use client";

import { Eye, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ShowcaseGroupId } from "./groups";
import { Section } from "./section";

/**
 * Showcase playground kit: a preview pane plus live prop controls for one component.
 *
 * Declare a playground with `defineControls<Props>({ controls, defaults, render })` and mount it with
 * `<Playground definition={...} title=... />`. Controls are written by hand (no type introspection), but
 * `ControlFor` makes TypeScript reject an option the component does not accept, and
 * `controlVariants()` feeds the contract test that renders every declared option.
 *
 * Public page: controls only change what the preview renders. Values are never sent anywhere and never
 * reach `dangerouslySetInnerHTML`, and playgrounds use demo data only.
 */

/** Prop values a control can edit. */
export type PlaygroundValue = string | number | boolean;
export type PlaygroundProps = Record<string, PlaygroundValue>;

type NumberControl = { type: "number"; min?: number; max?: number };

/** The control a prop of type `V` may declare: literal unions become `select`, `string` becomes `text`. */
export type ControlFor<V> = [V] extends [boolean]
  ? { type: "boolean" }
  : [V] extends [number]
    ? NumberControl
    : [V] extends [string]
      ? string extends V
        ? { type: "text"; placeholder?: string }
        : { type: "select"; options: readonly V[] }
      : never;

/** Lets a preview write back to its own controls, e.g. a dialog that closes itself must also flip `open`. */
export type SetPlaygroundProps<P extends PlaygroundProps> = (patch: Partial<P>) => void;

export type PlaygroundDefinition<P extends PlaygroundProps> = {
  controls: { [K in keyof P]: ControlFor<P[K]> };
  defaults: P;
  /** Most previews only read `props`; overlays use `set` to keep their `open` control in sync. */
  render: (props: P, set: SetPlaygroundProps<P>) => React.ReactNode;
};

/** Typed helper: `render` receives correctly typed props and an undeclared option fails to compile. */
export function defineControls<P extends PlaygroundProps>(definition: PlaygroundDefinition<P>): PlaygroundDefinition<P> {
  return definition;
}

type AnyControl =
  | { type: "select"; options: readonly string[] }
  | { type: "boolean" }
  | { type: "text"; placeholder?: string }
  | NumberControl;

function entries<P extends PlaygroundProps>(definition: PlaygroundDefinition<P>): [keyof P & string, AnyControl][] {
  return Object.entries(definition.controls) as [keyof P & string, AnyControl][];
}

/** One props object per declared `select` option (defaults plus that single change); used by the contract test. */
export function controlVariants<P extends PlaygroundProps>(definition: PlaygroundDefinition<P>): P[] {
  const variants: P[] = [];
  for (const [key, control] of entries(definition)) {
    if (control.type !== "select") continue;
    for (const option of control.options) variants.push({ ...definition.defaults, [key]: option });
  }
  return variants;
}

/** Marks the controls panel so an overlay can tell a click on a control from a click elsewhere. */
const CONTROLS_SELECTOR = "[data-playground-controls]";

/**
 * `onInteractOutside` handler for non-modal overlays (Popover): a click or focus move into the controls panel
 * must not dismiss the preview, otherwise flipping the `open` switch would fight the overlay's own dismissal.
 */
export function keepOpenForControls(event: Event) {
  const target = event.target;
  if (target instanceof Element && target.closest(CONTROLS_SELECTOR)) event.preventDefault();
}

/** Up to 4 options fit a toggle group; more would overflow a narrow panel, so they use a select. */
const TOGGLE_GROUP_MAX_OPTIONS = 4;

function ControlRow({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id} translate="no" className="font-mono">
        {label}
      </Label>
      {children}
    </div>
  );
}

function NumberField({
  id,
  value,
  min,
  max,
  onChange,
}: {
  id: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
}) {
  // Keep the typed text locally so the field can be emptied; only valid numbers reach the preview.
  const [draft, setDraft] = React.useState(String(value));
  React.useEffect(() => setDraft(String(value)), [value]);
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={draft}
      onBlur={() => setDraft(String(value))}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = event.target.valueAsNumber;
        if (Number.isNaN(next)) return;
        const lower = min === undefined ? next : Math.max(min, next);
        onChange(max === undefined ? lower : Math.min(max, lower));
      }}
    />
  );
}

function ControlField({
  name,
  control,
  value,
  onChange,
}: {
  name: string;
  control: AnyControl;
  value: PlaygroundValue;
  onChange: (next: PlaygroundValue) => void;
}) {
  const id = React.useId();
  switch (control.type) {
    case "select": {
      if (control.options.length > TOGGLE_GROUP_MAX_OPTIONS) {
        return (
          <ControlRow label={name} id={id}>
            <Select value={String(value)} onValueChange={onChange}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {control.options.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ControlRow>
        );
      }
      return (
        <div className="grid min-w-0 gap-1.5">
          <span id={id} translate="no" className="font-mono text-xs font-medium text-foreground">
            {name}
          </span>
          <ToggleGroup
            type="single"
            aria-labelledby={id}
            value={String(value)}
            // Radix reports "" when the active item is clicked again; a prop must always keep a value.
            onValueChange={(next) => next && onChange(next)}
            className="flex-wrap"
          >
            {control.options.map((option) => (
              <ToggleGroupItem key={option} value={option} translate="no" className="font-mono">
                {option}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      );
    }
    case "boolean":
      return (
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={id} translate="no" className="font-mono">
            {name}
          </Label>
          <Switch id={id} checked={value === true} onCheckedChange={onChange} />
        </div>
      );
    case "text":
      return (
        <ControlRow label={name} id={id}>
          <Input id={id} value={String(value)} placeholder={control.placeholder} onChange={(event) => onChange(event.target.value)} />
        </ControlRow>
      );
    case "number":
      return (
        <ControlRow label={name} id={id}>
          <NumberField id={id} value={Number(value)} min={control.min} max={control.max} onChange={onChange} />
        </ControlRow>
      );
  }
}

/**
 * A showcase `Section` with a live preview pane and a controls panel. Preview sits above the controls on
 * narrow screens and beside them from `lg`; Reset restores `definition.defaults`.
 */
export function Playground<P extends PlaygroundProps>({
  title,
  nav,
  group = "foundations",
  definition,
}: {
  title: string;
  nav?: string;
  group?: ShowcaseGroupId;
  definition: PlaygroundDefinition<P>;
}) {
  const t = useTranslations("showcase.playground");
  const [values, setValues] = React.useState<P>(definition.defaults);
  const set = React.useCallback<SetPlaygroundProps<P>>((patch) => setValues((current) => ({ ...current, ...patch })), []);
  return (
    <Section title={title} nav={nav} group={group}>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,19rem)]">
        {/* The component under test: a dotted canvas, so it reads as the stage rather than as a form. */}
        <section aria-label={t("preview")} className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card">
          <PaneHeader icon={<Eye />} label={t("preview")} />
          <div className="flex min-h-40 flex-1 flex-wrap items-center justify-center gap-2 overflow-x-auto bg-background bg-[radial-gradient(var(--border-strong)_1px,transparent_1px)] bg-[size:14px_14px] p-6">
            {definition.render(values, set)}
          </div>
        </section>
        {/* The tool panel: a tinted surface with its own header, so nothing in it can be mistaken for the preview. */}
        <fieldset
          data-playground-controls=""
          className="m-0 flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-muted p-0"
        >
          <legend className="sr-only">{t("controls")}</legend>
          <PaneHeader
            icon={<SlidersHorizontal />}
            label={t("controls")}
            action={
              <Button variant="secondary" size="sm" onClick={() => setValues(definition.defaults)}>
                {t("reset")}
              </Button>
            }
          />
          <div className="grid content-start gap-3 p-3">
            {entries(definition).map(([name, control]) => (
              <ControlField
                key={name}
                name={name}
                control={control}
                value={values[name] as PlaygroundValue}
                onChange={(next) => setValues((current) => ({ ...current, [name]: next }))}
              />
            ))}
          </div>
        </fieldset>
      </div>
    </Section>
  );
}

/** Visible caption of one pane. Both panes are already named for assistive tech (`aria-label`, `legend`), so the caption text is hidden from it. */
function PaneHeader({ icon, label, action }: { icon: React.ReactNode; label: string; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 border-b border-border bg-card px-3 py-1">
      <span
        aria-hidden
        className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground [&_svg]:size-3.5"
      >
        {icon}
        {label}
      </span>
      {action}
    </div>
  );
}
