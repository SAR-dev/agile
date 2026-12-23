CREATE TRIGGER work_plan_items_set_updated_at BEFORE UPDATE ON public.work_plan_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER work_sessions_set_updated_at BEFORE UPDATE ON public.work_sessions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
