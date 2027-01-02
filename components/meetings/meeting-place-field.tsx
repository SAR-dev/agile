"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MeetingFormValues } from "./meeting-form";

export type PlaceOption = { id: string; name: string; capacity: number | null };

/** A place from the workspace's list, or free text for a one-off location. */
export function MeetingPlaceField({
  values,
  patch,
  id,
  places,
  locked,
  selectClassName,
}: {
  values: MeetingFormValues;
  patch: (next: Partial<MeetingFormValues>) => void;
  id: (field: string) => string;
  places: PlaceOption[];
  locked: boolean;
  selectClassName: string;
}) {
  const t = useTranslations("meetings");
  // A timed booking needs a length, so picking a place fills the default in where there is none.
  const choose = (placeId: string) => patch({ placeId, ...(placeId && values.startsAt && !values.duration ? { duration: "30" } : {}) });

  return (
    <fieldset disabled={locked} className="m-0 grid min-w-0 content-start gap-1.5 border-0 p-0">
      {places.length > 0 ? (
        <>
          <Label htmlFor={id("place")}>{t("place")}</Label>
          <select id={id("place")} value={values.placeId} onChange={(e) => choose(e.target.value)} className={selectClassName}>
            <option value="">{t("noPlace")}</option>
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {place.capacity ? t("placeWithCapacity", { name: place.name, capacity: place.capacity }) : place.name}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {values.placeId ? null : (
        <>
          <Label htmlFor={id("location")}>{t("location")}</Label>
          <Input id={id("location")} value={values.location} onChange={(e) => patch({ location: e.target.value })} maxLength={200} />
        </>
      )}
    </fieldset>
  );
}
