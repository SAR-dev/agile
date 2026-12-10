export type ActionError = { code: string; message: string; fields?: Record<string, string>; key?: string };

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(code: string, message: string, fields?: Record<string, string>, key?: string): ActionResult<never> {
  return { ok: false, error: { code, message, fields, key } };
}
