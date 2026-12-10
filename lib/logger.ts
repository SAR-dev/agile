import pino from "pino";
import { env } from "@/lib/env";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.NODE_ENV === "production" ? "info" : "debug",
  redact: {
    paths: [
      "email",
      "code",
      "token",
      "tokenHash",
      "sessionId",
      "secret",
      "totpSecret",
      "recoveryCode",
      "password",
      "authorization",
      "apiKey",
      "apiKeyEnc",
      "cookie",
    ],
    remove: true,
  },
});
