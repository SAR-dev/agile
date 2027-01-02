"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { matchesZone, offsetLabel } from "@/lib/timezone";

const TIMEZONES = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC")];

/** Mounted only while open, so the offsets are worked out when they are needed. */
function ZoneList({ value, onSelect }: { value: string; onSelect: (zone: string) => void }) {
  const t = useTranslations("account");
  const zones = React.useMemo(() => {
    const now = new Date();
    // A saved alias (say Asia/Kolkata) may be missing from the runtime's list.
    const all = TIMEZONES.includes(value) ? TIMEZONES : [value, ...TIMEZONES];
    return all.map((zone) => ({ zone, offset: offsetLabel(zone, now) }));
  }, [value]);
  return (
    <Command defaultValue={value} filter={(zone, search, keywords) => (matchesZone(zone, keywords?.[0] ?? "", search) ? 1 : 0)}>
      <CommandInput placeholder={t("timezoneSearch")} aria-label={t("timezoneSearch")} />
      <CommandList>
        <CommandEmpty>{t("timezoneEmpty")}</CommandEmpty>
        {zones.map(({ zone, offset }) => (
          <CommandItem key={zone} value={zone} keywords={[offset]} onSelect={() => onSelect(zone)}>
            <Check aria-hidden="true" className={zone === value ? "opacity-100" : "opacity-0"} />
            <span className="truncate">
              {zone} ({offset})
            </span>
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  );
}

export function TimezoneSelect({
  value,
  onChange,
  disabled,
  ...props
}: {
  value: string;
  onChange: (zone: string) => void;
  disabled?: boolean;
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" disabled={disabled} className="w-full justify-between font-normal" {...props}>
          <span className="truncate">
            {value} ({offsetLabel(value)})
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0">
        <ZoneList
          value={value}
          onSelect={(zone) => {
            onChange(zone);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
