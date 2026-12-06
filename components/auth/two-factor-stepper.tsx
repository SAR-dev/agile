import { Stepper } from "@/components/ui/stepper";

const TWO_FACTOR_STEPS = [
  { id: "scan", label: "Scan" },
  { id: "confirm", label: "Confirm" },
  { id: "save", label: "Save codes" },
] as const;

type TwoFactorStep = (typeof TWO_FACTOR_STEPS)[number]["id"];

/** Progress for the "Enable two-factor" wizard: scan QR code, confirm with a code, save recovery codes. */
function TwoFactorStepper({ step, className }: { step: TwoFactorStep; className?: string }) {
  const current = TWO_FACTOR_STEPS.findIndex((s) => s.id === step);
  return <Stepper steps={TWO_FACTOR_STEPS} current={current} label="Two-factor setup progress" className={className} />;
}

export type { TwoFactorStep };
export { TWO_FACTOR_STEPS, TwoFactorStepper };
