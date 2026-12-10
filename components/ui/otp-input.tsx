"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";

type OtpInputProps = {
  /** Number of boxes. Default 6. */
  length?: number;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called once, when the last box gets filled (typing, paste, or autofill). */
  onComplete?: (value: string) => void;
  /** Adds a hidden input so the code posts with a native form / server action. */
  name?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Focus the first empty box on mount. */
  autoFocus?: boolean;
  /** Accessible name of the group, e.g. "Sign-in code". */
  "aria-label"?: string;
  "aria-describedby"?: string;
  className?: string;
};

const onlyDigits = (s: string) => s.replace(/\D/g, "");

/**
 * Six-box one-time code input (digits only).
 * - The value is always a contiguous string; boxes fill left to right.
 * - Auto-advance on typing, Backspace goes back, arrows / Home / End move focus.
 * - Paste (and iOS / Android SMS autofill) fills all boxes at once.
 * - Works controlled (`value`) or uncontrolled (`defaultValue`).
 * The browser-side digit filter is a convenience; the server validates the code again.
 */
function OtpInput({
  length = 6,
  value: valueProp,
  defaultValue = "",
  onValueChange,
  onComplete,
  name,
  disabled,
  invalid,
  autoFocus,
  className,
  "aria-label": ariaLabel,
  "aria-describedby": describedBy,
}: OtpInputProps) {
  const t = useTranslations("common");
  const [inner, setInner] = React.useState(() => onlyDigits(defaultValue).slice(0, length));
  const value = valueProp ?? inner;
  // Latest value, updated synchronously on commit: focus moves right after a keystroke, before React re-renders.
  const latest = React.useRef(value);
  latest.current = value;
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  // Boxes are positional, so a stable per-position id is the correct React key.
  const slots = React.useMemo(() => Array.from({ length }, (_, i) => `slot-${i}`), [length]);

  const focusBox = React.useCallback(
    (index: number) => {
      const box = refs.current[Math.max(0, Math.min(index, length - 1))];
      box?.focus();
    },
    [length],
  );

  const autoFocused = React.useRef(false);
  React.useEffect(() => {
    // Once, on mount: later value changes must not steal focus.
    if (!autoFocus || autoFocused.current) return;
    autoFocused.current = true;
    focusBox(Math.min(value.length, length - 1));
  }, [autoFocus, focusBox, length, value.length]);

  const commit = (next: string) => {
    if (next === value) return;
    latest.current = next;
    if (valueProp === undefined) setInner(next);
    onValueChange?.(next);
    if (next.length === length) onComplete?.(next);
  };

  /** Insert `digits` at box `index`, replacing what is there. Returns the box that should get focus. */
  const insertAt = (index: number, digits: string, replaceCount: number) => {
    const at = Math.min(index, value.length);
    const next = (value.slice(0, at) + digits + value.slice(at + replaceCount)).slice(0, length);
    commit(next);
    focusBox(Math.min(at + digits.length, length - 1));
  };

  const handleChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = onlyDigits(e.target.value);
    const current = value[index] ?? "";
    if (raw === "") {
      // Box emptied by cut / selection delete.
      if (current) commit(value.slice(0, index) + value.slice(index + 1));
      return;
    }
    // A box that already held a digit now has two: keep the one that was just typed.
    if (current && raw.length === 2) {
      const typed = raw.replace(current, "")[0] ?? current;
      insertAt(index, typed, 1);
      return;
    }
    // Single digit, or several at once (autofill / drag-drop).
    insertAt(index, raw, current ? 1 : 0);
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "Backspace": {
        e.preventDefault();
        const target = index < value.length ? index : value.length - 1;
        if (target < 0) return;
        commit(value.slice(0, target) + value.slice(target + 1));
        focusBox(target);
        break;
      }
      case "Delete":
        e.preventDefault();
        if (index < value.length) commit(value.slice(0, index) + value.slice(index + 1));
        break;
      case "ArrowLeft":
        e.preventDefault();
        focusBox(index - 1);
        break;
      case "ArrowRight":
        e.preventDefault();
        focusBox(Math.min(index + 1, value.length));
        break;
      case "Home":
        e.preventDefault();
        focusBox(0);
        break;
      case "End":
        e.preventDefault();
        focusBox(value.length);
        break;
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const digits = onlyDigits(e.clipboardData.getData("text")).slice(0, length);
    if (!digits) return;
    // A full code replaces everything; a partial paste is inserted at the box.
    if (digits.length === length) {
      commit(digits);
      focusBox(length - 1);
    } else {
      insertAt(index, digits, value.length - Math.min(index, value.length));
    }
  };

  const handleFocus = (index: number, e: React.FocusEvent<HTMLInputElement>) => {
    // Keep the code contiguous: clicking past the end lands on the first empty box.
    if (index > latest.current.length) {
      focusBox(latest.current.length);
      return;
    }
    e.target.select();
  };

  return (
    <fieldset data-slot="otp-input" aria-describedby={describedBy} className={cn("m-0 flex w-full min-w-0 gap-2 border-0 p-0", className)}>
      <legend className="sr-only">{ariaLabel ?? t("oneTimeCode")}</legend>
      {slots.map((slot, i) => (
        <input
          key={slot}
          ref={(el) => {
            refs.current[i] = el;
          }}
          data-slot="otp-box"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          // Only the first box asks the browser for SMS / password-manager autofill.
          autoComplete={i === 0 ? "one-time-code" : "off"}
          autoCorrect="off"
          spellCheck={false}
          aria-label={t("digitOf", { index: i + 1, length })}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          value={value[i] ?? ""}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          onFocus={(e) => handleFocus(i, e)}
          className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-card text-center font-mono text-xl font-medium text-foreground caret-transparent outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20"
        />
      ))}
      {name ? <input type="hidden" name={name} value={value} /> : null}
    </fieldset>
  );
}

export type { OtpInputProps };
export { OtpInput };
