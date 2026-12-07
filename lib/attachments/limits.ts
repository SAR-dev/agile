/** 25 MB per file (phase 5 limit). */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** Simple per-workspace quota, checked as the SUM of stored attachment sizes. */
export const WORKSPACE_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;

/** Executable and script extensions that are refused at upload request time. */
export const BLOCKED_EXTENSIONS = new Set([
  "exe",
  "msi",
  "msp",
  "cab",
  "bat",
  "cmd",
  "com",
  "pif",
  "scr",
  "vbs",
  "vbe",
  "wsf",
  "ps1",
  "psm1",
  "sh",
  "bash",
  "app",
  "apk",
  "xapk",
]);

/**
 * File signatures (as reported by `file-type`) that mean the bytes are an
 * executable or disk image no matter what the extension claims. Checked on
 * confirm, when we can actually read the uploaded bytes.
 */
export const SNIFFED_BLOCKED_EXTENSIONS = new Set(["pe", "elf", "macho", "dmg"]);

/** Extension → MIME for content `file-type` cannot sniff (text formats, docs, …). */
export const EXTENSION_MIME: Record<string, string> = {
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  xml: "application/xml",
  yml: "application/yaml",
  yaml: "application/yaml",
  html: "text/html",
  css: "text/css",
  ts: "text/plain",
  tsx: "text/plain",
  js: "text/javascript",
  mjs: "text/javascript",
  cjs: "text/javascript",
  py: "text/x-python",
  rs: "text/x-rust",
  go: "text/x-go",
  java: "text/x-java",
  sql: "application/sql",
  pdf: "application/pdf",
  zip: "application/zip",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ics: "text/calendar",
};
