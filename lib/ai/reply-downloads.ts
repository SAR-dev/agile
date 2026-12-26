/** Turns parts of an assistant reply into files, in the browser. */

const CODE_EXTENSIONS: Record<string, string> = {
  bash: "sh",
  csv: "csv",
  css: "css",
  go: "go",
  html: "html",
  java: "java",
  javascript: "js",
  js: "js",
  json: "json",
  jsx: "jsx",
  markdown: "md",
  md: "md",
  python: "py",
  py: "py",
  rust: "rs",
  sql: "sql",
  tsx: "tsx",
  typescript: "ts",
  ts: "ts",
  xml: "xml",
  yaml: "yaml",
  yml: "yaml",
};

/** The language comes from the model, so only known names pick an extension. */
export function codeFileName(language: string): string {
  const key = language.trim().toLowerCase();
  return `snippet.${Object.hasOwn(CODE_EXTENSIONS, key) ? CODE_EXTENSIONS[key] : "txt"}`;
}

function csvCell(value: string): string {
  const plain = value.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
  // A spreadsheet runs a cell that starts like a formula. Ordinary numbers are left alone.
  const formula = /^[=+\-@\t\r]/.test(plain) && !/^[+-]?\d+(?:[.,]\d+)*%?$/.test(plain);
  const safe = formula ? `'${plain}` : plain;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function tableToCsv(rows: readonly (readonly string[])[]): string {
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function saveTextFile(name: string, content: string, type = "text/plain"): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
