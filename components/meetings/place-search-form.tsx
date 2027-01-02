import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PlaceSearch } from "@/lib/places/search-params";

/** A plain GET form: the search lives in the URL. */
export function PlaceSearchForm({ search }: { search: PlaceSearch }) {
  const t = useTranslations("meetings");
  // The key resets the uncontrolled inputs when the URL changes under the form.
  const key = `${search.date} ${search.time} ${search.durationMinutes}`;
  return (
    <form key={key} method="get" className="flex flex-wrap items-end gap-2" data-slot="place-search">
      <div className="grid gap-1.5">
        <Label htmlFor="place-search-date">{t("date")}</Label>
        <Input id="place-search-date" name="date" type="date" required defaultValue={search.date} className="w-40" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="place-search-time">{t("startTime")}</Label>
        <Input id="place-search-time" name="time" type="time" required defaultValue={search.time} className="w-32" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="place-search-duration">{t("durationMinutes")}</Label>
        <Input
          id="place-search-duration"
          name="duration"
          type="number"
          min={5}
          max={480}
          defaultValue={search.durationMinutes}
          className="w-28"
        />
      </div>
      <Button type="submit">{t("findFreePlaces")}</Button>
    </form>
  );
}
