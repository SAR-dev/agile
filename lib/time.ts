/** Injectable clock for time-dependent rules and tests. */
let fixed: Date | null = null;

export function now(): Date {
  return fixed ? new Date(fixed.getTime()) : new Date();
}

export function setNow(value: Date | null): void {
  fixed = value ? new Date(value.getTime()) : null;
}
