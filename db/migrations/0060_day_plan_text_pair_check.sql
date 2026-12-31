ALTER TABLE "work_plan_items" ADD CONSTRAINT "work_plan_items_plain_text_pair" CHECK (("work_plan_items"."source_type"::text = 'text') = ("work_plan_items"."plain_text" is not null));
