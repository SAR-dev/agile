import pino from "pino";
import { env } from "@/lib/env";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.NODE_ENV === "production" ? "info" : "debug",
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
