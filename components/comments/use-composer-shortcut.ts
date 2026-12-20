"use client";

import * as React from "react";
import { isEditorTarget, isTypingTarget } from "@/lib/client/is-typing-target";

/** Set on the scope while the shortcut is live; the composer's resting hint is only visible inside it. */
const SCOPE_ATTRIBUTE = "data-composer-shortcut";
const MAIN_COMPOSER_FIELD = "[data-slot='comment-composer'] [contenteditable='true']";
const DIALOG = '[role="dialog"], [role="alertdialog"]';

type Scope = React.RefObject<HTMLElement | null> | string;

function resolveScope(scope: Scope): HTMLElement | null {
  return typeof scope === "string" ? document.querySelector<HTMLElement>(scope) : scope.current;
}

function placeCaretAtEnd(field: HTMLElement) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * `M` focuses the main comment composer inside `scope` (a ref, or a selector for a section the
 * calling component renders itself) and scrolls it into view. While it is live the scope carries
 * `data-composer-shortcut`, which reveals the composer's "M to comment" hint.
 * Ignored while typing in any field or editor, with a modifier held, and while a dialog
 * that does not contain the scope is open. The main composer is the first one in the scope
 * (replies and edits open below it). `beforeFocus` lets the caller reveal it first, for
 * example by switching to the Comments tab.
 */
export function useComposerShortcut(scope: Scope, beforeFocus?: () => void) {
  const beforeRef = React.useRef(beforeFocus);
  beforeRef.current = beforeFocus;

  React.useEffect(() => {
    const element = resolveScope(scope);
    element?.setAttribute(SCOPE_ATTRIBUTE, "");
    return () => element?.removeAttribute(SCOPE_ATTRIBUTE);
  }, [scope]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "m") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.isComposing || event.defaultPrevented) return;
      const element = resolveScope(scope);
      if (!element) return;
      const target = event.target;
      if (isTypingTarget(target) || isEditorTarget(target)) return;
      const dialog = target instanceof Element ? target.closest(DIALOG) : null;
      if (dialog && !dialog.contains(element)) return;
      event.preventDefault();
      beforeRef.current?.();
      // Wait one frame so a tab switched by `beforeFocus` has rendered its composer.
      requestAnimationFrame(() => {
        const field = resolveScope(scope)?.querySelector<HTMLElement>(MAIN_COMPOSER_FIELD);
        if (!field) return;
        field.focus({ preventScroll: true });
        placeCaretAtEnd(field);
        field.scrollIntoView?.({ block: "center" });
      });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [scope]);
}
