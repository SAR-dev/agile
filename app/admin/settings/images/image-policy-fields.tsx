import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldHint } from "../field-layout";

type PolicyNumberFieldProps = {
  id: string;
  label: string;
  value: string | number;
  step?: string;
  min?: string;
  disabled?: boolean;
  error?: string;
  hint?: string;
  /** Raw input text: the caller owns parsing so each field keeps its own rules. */
  onRawChange: (raw: string) => void;
};

/** A labelled numeric policy input with its hint and error wired for screen readers. */
export function PolicyNumberField({ id, label, value, step, min, disabled, error, hint, onRawChange }: PolicyNumberFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs font-medium">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        step={step}
        min={min}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        value={value}
        onChange={(event) => onRawChange(event.target.value)}
      />
      <FieldHint id={`${id}-hint`}>{hint}</FieldHint>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type PolicyCheckFieldProps = {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
};

/** A labelled checkbox row for a boolean policy flag. */
export function PolicyCheckField({ id, label, checked, disabled, onCheckedChange }: PolicyCheckFieldProps) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(value) => onCheckedChange(value === true)} />
      <Label htmlFor={id} className="text-xs font-medium">
        {label}
      </Label>
    </div>
  );
}
