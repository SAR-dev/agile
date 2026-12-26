import pino from "pino";
import { env } from "@/lib/env";
import { safeLogArgument } from "@/lib/log-safe";

export const errorLogging = {
  hooks: {
    // Runs before pino reads anything from an error, including its default log message.
    logMethod(args, method) {
      method.apply(this, args.map(safeLogArgument) as Parameters<typeof method>);
    },
  },
  // Already made safe above; pino's own serializer would fold the cause away.
  serializers: { err: (value: unknown) => value },
} satisfies pino.LoggerOptions;

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.NODE_ENV === "production" ? "info" : "debug",
  ...errorLogging,
  redact: {
    paths: [
      "email",
      "*.email",
      "code",
      "*.code",
      "token",
      "*.token",
      "*.tokenHash",
      "tokenHash",
      "sessionId",
      "*.sessionId",
      "secret",
      "*.secret",
      "totpSecret",
      "recoveryCode",
      "*.recoveryCode",
      "password",
      "*.password",
      "authorization",
      "*.authorization",
      "apiKey",
      "*.apiKey",
      "apiKeyEnc",
      "*.apiKeyEnc",
      "cookie",
      "*.cookie",
      "err.config",
      "err.request",
    ],
    remove: true,
  },
});
