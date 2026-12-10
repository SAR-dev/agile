import { useTranslations } from "next-intl";
import { Stepper } from "@/components/ui/stepper";

const TWO_FACTOR_STEPS = [
  { id: "scan", label: "Scan" },
  { id: "confirm", label: "Confirm" },
  { id: "save", label: "Save codes" },
] as const;

type TwoFactorStep = (typeof TWO_FACTOR_STEPS)[number]["id"];

/** Progress for the "Enable two-factor" wizard: scan QR code, confirm with a code, save recovery codes. */
function TwoFactorStepper({ step, className }: { step: TwoFactorStep; className?: string }) {
  const t = useTranslations("account");
  const label = (id: TwoFactorStep) => (id === "scan" ? t("stepScan") : id === "confirm" ? t("stepConfirm") : t("stepSaveCodes"));
  const steps = TWO_FACTOR_STEPS.map((item) => ({ ...item, label: label(item.id) }));
  const current = TWO_FACTOR_STEPS.findIndex((s) => s.id === step);
  return <Stepper steps={steps} current={current} label={t("twoFactorProgress")} className={className} />;
}

export type { TwoFactorStep };
export { TWO_FACTOR_STEPS, TwoFactorStepper };
