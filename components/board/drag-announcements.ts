/**
 * Localized screen-reader announcements for board/backlog drag-and-drop.
 * dnd-kit's defaults are English ("Picked up ..."); passing these keeps
 * keyboard drags understandable in both shipped locales. Labels come
 * from the sortable item's data (`title`), falling back to its id.
 */
type DragTranslator = (key: string, values: Record<string, string>) => string;
type DragNode = { id: string | number; data?: { current?: unknown } };

function labelOf(node: DragNode | null | undefined): string {
  const title = (node?.data?.current as { title?: unknown } | undefined)?.title;
  return typeof title === "string" && title ? title : String(node?.id ?? "");
}

export function dragAnnouncements(t: DragTranslator) {
  return {
    onDragStart: ({ active }: { active: DragNode }) => t("dragStart", { label: labelOf(active) }),
    onDragOver: ({ active, over }: { active: DragNode; over: DragNode | null }) =>
      t("dragOver", { label: labelOf(active), overLabel: labelOf(over) }),
    onDragEnd: ({ active, over }: { active: DragNode; over: DragNode | null }) =>
      over ? t("dragEnd", { label: labelOf(active), overLabel: labelOf(over) }) : t("dragEndOutside", { label: labelOf(active) }),
    onDragCancel: ({ active }: { active: DragNode }) => t("dragCancel", { label: labelOf(active) }),
  };
}
