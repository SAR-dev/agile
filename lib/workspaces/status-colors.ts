/** Colours a status can take. Each has `--status-<name>-{bg,fg,bar}` tokens in `app/globals.css`. */
export const STATUS_COLORS = ["todo", "progress", "done", "amber", "red", "purple", "pink"] as const;

export type StatusColor = (typeof STATUS_COLORS)[number];
