export function scrubText(text: unknown): string;
export function initErrorReporting(options: {
  dsn: string | undefined;
  environment?: string;
  runtime: "app" | "worker";
  unhandledRejections?: "warn" | "strict";
}): void;
export function reportError(error: unknown, context?: { log?: string; tags?: Record<string, string> }): void;
export function reportLogCall(args: unknown[], transform?: (error: Error) => unknown): void;
export function flushErrorReporting(timeoutMs?: number): Promise<void>;
