import { randomUUID } from "node:crypto";

/** Correlation id for a /api/jobs/* call: the caller's x-request-id (the worker sends its pg-boss job id), else a fresh UUID. */
export function jobRequestId(request: Request): string {
  return request.headers.get("x-request-id") ?? randomUUID();
}

/** Echo the correlation id back so caller and route logs can be joined. */
export function withJobRequestId(requestId: string, response: Response): Response {
  response.headers.set("x-request-id", requestId);
  return response;
}
