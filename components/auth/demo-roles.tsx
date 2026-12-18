"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type DemoRoleKey = "system-admin" | "project-admin" | "project-member";

/** One demo role and the fixed address it signs in as. The server page passes these in (see `DEMO_ACCOUNTS`). */
export type DemoRoleOption = { role: DemoRoleKey; email: string };

const LABELS = {
  "system-admin": { name: "demoRoleSystemAdmin", hint: "demoRoleSystemAdminHint" },
  "project-admin": { name: "demoRoleProjectAdmin", hint: "demoRoleProjectAdminHint" },
  "project-member": { name: "demoRoleProjectMember", hint: "demoRoleProjectMemberHint" },
} as const;

/**
 * Demo mode: three role buttons above the email form. Picking one only sets the email in the parent form;
 * nothing is submitted until the person presses the form's own button.
 */
function DemoRoles({
  roles,
  selectedEmail,
  onSelect,
  disabled,
  className,
}: {
  roles: readonly DemoRoleOption[];
  selectedEmail?: string;
  onSelect: (email: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const t = useTranslations("auth");
  const selected = selectedEmail?.trim().toLowerCase();
  return (
    <fieldset data-slot="demo-roles" className={cn("m-0 flex min-w-0 flex-col gap-2 border-0 p-0", className)}>
      <legend className="mb-2 grid gap-0.5 p-0">
        <span className="text-sm font-medium">{t("demoRolesLabel")}</span>
        <span className="text-xs text-muted-foreground">{t("demoRolesHint")}</span>
      </legend>
      {roles.map(({ role, email }) => {
        const active = selected === email;
        return (
          <Button
            key={role}
            type="button"
            variant="secondary"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelect(email)}
            className={cn(
              "h-auto w-full flex-col items-start gap-0.5 py-2 text-left whitespace-normal",
              active && "border-primary bg-primary-subtle text-primary-strong",
            )}
          >
            <span className="font-medium">{t(LABELS[role].name)}</span>
            <span className="text-xs font-normal text-muted-foreground">{t(LABELS[role].hint)}</span>
          </Button>
        );
      })}
    </fieldset>
  );
}

export { DemoRoles };
