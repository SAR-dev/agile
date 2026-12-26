import "server-only";
import { Worker } from "node:worker_threads";
import { MAX_PDF_PAGES } from "./chat-file-limits";

/** More than is ever sent to the model (CHAT_FILE_TEXT_CAP), so a cut file is still reported as shortened. */
const MAX_PDF_TEXT_CHARS = 100_000;
const PDF_TIMEOUT_MS = 15_000;
const PDF_HEAP_MB = 256;

export type PdfProblem = "encrypted" | "pages" | "scanned" | "timeout" | "unreadable";
export type PdfResult = { ok: true; text: string } | { ok: false; problem: PdfProblem };

// Plain JavaScript, evaluated in a worker: parsing can run for a long time without yielding, and only
// terminating a thread stops it. `unpdf` resolves from the working directory, so next.config.ts
// lists it for tracing.
const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
(async () => {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(workerData.bytes, { isEvalSupported: false, verbosity: 0 });
  if (pdf.numPages > workerData.maxPages) return { ok: false, problem: "pages" };
  let text = "";
  for (let number = 1; number <= pdf.numPages && text.length < workerData.maxChars; number += 1) {
    const page = await pdf.getPage(number);
    const content = await page.getTextContent();
    for (const item of content.items) if ("str" in item) text += item.str + (item.hasEOL ? "\\n" : "");
    text += "\\n\\n";
  }
  text = text.replaceAll("\\u0000", "").slice(0, workerData.maxChars).trim();
  return text ? { ok: true, text } : { ok: false, problem: "scanned" };
})().then(
  (result) => parentPort.postMessage(result),
  (error) => parentPort.postMessage({ ok: false, problem: error?.name === "PasswordException" ? "encrypted" : "unreadable" }),
);
`;

/** The selectable text of a PDF. Never throws for a bad file: the reason is returned. */
export function extractPdfText(bytes: Buffer, timeoutMs = PDF_TIMEOUT_MS): Promise<PdfResult> {
  // A copy: pdf.js takes ownership of the buffer it is given.
  const copy = new Uint8Array(bytes);
  const worker = new Worker(WORKER, {
    eval: true,
    workerData: { bytes: copy, maxPages: MAX_PDF_PAGES, maxChars: MAX_PDF_TEXT_CHARS },
    transferList: [copy.buffer],
    resourceLimits: { maxOldGenerationSizeMb: PDF_HEAP_MB },
  });
  return new Promise((resolve) => {
    const finish = (result: PdfResult) => {
      clearTimeout(timer);
      void worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, problem: "timeout" }), timeoutMs);
    worker.once("message", finish);
    // Out of memory, or anything the worker could not catch.
    worker.once("error", () => finish({ ok: false, problem: "unreadable" }));
    worker.once("exit", () => finish({ ok: false, problem: "unreadable" }));
  });
}
