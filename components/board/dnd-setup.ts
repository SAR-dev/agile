"use client";

import {
  type CollisionDetection,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

/**
 * Cuts drop targets inside a scrolling board column down to what can be seen. Scrolled-out cards
 * keep their rect, so they could otherwise be picked through the column header or Create button.
 */
function visibleTargets({ droppableContainers, droppableRects }: Parameters<CollisionDetection>[0]) {
  const rects = new Map(droppableRects);
  const containers = droppableContainers.filter(({ id, node }) => {
    const view = node.current?.closest('[data-slot="board-column-dropzone"]')?.getBoundingClientRect();
    const rect = rects.get(id);
    if (!view || !rect) return true;
    const top = Math.max(rect.top, view.top);
    const bottom = Math.min(rect.bottom, view.bottom);
    if (bottom <= top) return false;
    rects.set(id, { top, bottom, left: rect.left, right: rect.right, width: rect.width, height: bottom - top });
    return true;
  });
  return { droppableContainers: containers, droppableRects: rects };
}

/** Pointer position decides the target list; corners are only a fallback. */
export const collisionDetection: CollisionDetection = (args) => {
  // Keyboard drags have no pointer and must reach cards that are still scrolled out of view.
  if (!args.pointerCoordinates) return closestCorners(args);
  const seen = { ...args, ...visibleTargets(args) };
  const pointer = pointerWithin(seen);
  return pointer.length > 0 ? pointer : closestCorners(seen);
};

/** Pointer, touch and keyboard activation shared by the board and the backlog. */
export function useDragSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
}
