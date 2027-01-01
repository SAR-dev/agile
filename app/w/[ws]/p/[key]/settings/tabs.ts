/** The Project settings tabs, as `?tab=` in the URL. The screenshot job captures each one. */
export const SETTINGS_TABS = ["general", "members", "workflow", "fields", "labels", "releases", "templates", "docs", "danger"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];
