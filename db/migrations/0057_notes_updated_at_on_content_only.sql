-- Reordering only changes "rank". It must not move "updated_at", which is both the
-- date shown in the list and the version a save is checked against.
DROP TRIGGER notes_set_updated_at ON public.notes;--> statement-breakpoint
CREATE TRIGGER notes_set_updated_at BEFORE UPDATE ON public.notes FOR EACH ROW WHEN (OLD.title IS DISTINCT FROM NEW.title OR OLD.body_json IS DISTINCT FROM NEW.body_json) EXECUTE FUNCTION public.set_updated_at();
