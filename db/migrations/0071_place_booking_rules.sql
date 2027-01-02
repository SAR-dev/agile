-- Meeting places: booking rules the database enforces itself.
-- btree_gist lets the exclusion constraint compare uuids with "=" inside a GiST index.
-- It is a trusted extension (PostgreSQL 13+): the database owner can create it.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE TRIGGER places_set_updated_at BEFORE UPDATE ON public.places FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
--> statement-breakpoint
-- The only writer of booked_from/booked_to: a meeting holds its place unless it is archived.
CREATE FUNCTION public.meetings_set_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- A timed meeting in a place always has a length (30 minutes by default).
  IF NEW.place_id IS NOT NULL AND NEW.starts_at IS NOT NULL AND NEW.duration_minutes IS NULL THEN
    NEW.duration_minutes := 30;
  END IF;

  IF NEW.place_id IS NULL OR NEW.archived_at IS NOT NULL THEN
    NEW.booked_from := NULL;
    NEW.booked_to := NULL;
  ELSIF NEW.starts_at IS NOT NULL THEN
    NEW.booked_from := NEW.starts_at;
    NEW.booked_to := NEW.starts_at + make_interval(mins => NEW.duration_minutes);
  ELSE
    -- All-day: midnight to midnight in the creator's zone (23 or 25 hours across a DST change).
    BEGIN
      NEW.booked_from := NEW.meeting_date::timestamp AT TIME ZONE coalesce(NEW.time_zone, 'UTC');
      NEW.booked_to := (NEW.meeting_date + 1)::timestamp AT TIME ZONE coalesce(NEW.time_zone, 'UTC');
    EXCEPTION WHEN invalid_parameter_value THEN
      -- A zone name this server does not know must not block the write.
      NEW.booked_from := NEW.meeting_date::timestamp AT TIME ZONE 'UTC';
      NEW.booked_to := (NEW.meeting_date + 1)::timestamp AT TIME ZONE 'UTC';
    END;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER meetings_set_booking BEFORE INSERT OR UPDATE ON public.meetings FOR EACH ROW EXECUTE FUNCTION public.meetings_set_booking();
--> statement-breakpoint
-- Half-open ranges: a booking may start the minute the previous one ends.
ALTER TABLE public.meetings ADD CONSTRAINT meetings_place_no_overlap
  EXCLUDE USING gist (place_id WITH =, tstzrange(booked_from, booked_to) WITH &&) WHERE (booked_from IS NOT NULL);
