"use client";

import { DueDatePicker } from "./due-date-picker";
import type { PickerProps } from "./option-picker";

/**
 * Start-date picker: the due-date picker's draft/Apply behaviour with
 * start-date wording (promoted from the showcase StartDatePickerDemo).
 */
export function StartDatePicker(props: PickerProps<string>) {
  return <DueDatePicker {...props} field="start" />;
}
