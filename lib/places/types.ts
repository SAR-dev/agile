export type PlaceView = {
  id: string;
  name: string;
  capacity: number | null;
  note: string | null;
  archived: boolean;
};

/** The place shown next to a meeting. */
export type MeetingPlaceView = Pick<PlaceView, "id" | "name" | "archived">;
