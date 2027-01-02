import { isValidISODate } from "@/lib/calendar/model";

export type PlaceSearch = {
  date: string;
  /** `HH:mm`, or "" when no search was asked for. */
  time: string;
  durationMinutes: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** URL state of the places page; every invalid value falls back to its default. */
export function parsePlaceSearch(raw: RawParams, todayIso: string): PlaceSearch {
  const date = first(raw.date);
  const time = first(raw.time) ?? "";
  const minutes = Number(first(raw.duration));
  return {
    date: isValidISODate(date) ? date : todayIso,
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : "",
    durationMinutes: Number.isInteger(minutes) && minutes >= 5 && minutes <= 480 ? minutes : 30,
  };
}
