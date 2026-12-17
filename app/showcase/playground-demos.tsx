"use client";

import { useTranslations } from "next-intl";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { defineControls, Playground } from "./playground";

type ButtonPlaygroundProps = {
  variant: NonNullable<React.ComponentProps<typeof Button>["variant"]>;
  size: NonNullable<React.ComponentProps<typeof Button>["size"]>;
  disabled: boolean;
  children: string;
};

/** Pure definition, exported so the contract test can render every declared option. */
export function buttonPlayground(sampleText: string) {
  return defineControls<ButtonPlaygroundProps>({
    controls: {
      variant: { type: "select", options: ["default", "secondary", "subtle", "ghost", "destructive", "link"] },
      size: { type: "select", options: ["default", "sm", "icon", "icon-sm"] },
      disabled: { type: "boolean" },
      children: { type: "text" },
    },
    defaults: { variant: "default", size: "default", disabled: false, children: sampleText },
    render: ({ children, ...props }) => <Button {...props}>{children}</Button>,
  });
}

/** Interactive playgrounds, one per component, each next to its static gallery. Demo data only: this page is public. */
export default function PlaygroundShowcase() {
  const t = useTranslations("showcase.playground");
  return <Playground title={t("buttonTitle")} nav={t("buttonNav")} definition={buttonPlayground(t("buttonSample"))} />;
}
