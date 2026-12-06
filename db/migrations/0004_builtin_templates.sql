-- Custom SQL migration file, put your code below! --
-- Built-in page templates (section 5.3). workspace_id is null => available to every workspace.
INSERT INTO "page_templates" ("id", "workspace_id", "name", "description", "content_json", "is_builtin", "created_by")
VALUES
  ('11111111-1111-4111-8111-111111111111', NULL, 'Meeting notes', 'Agenda, discussion and action items',
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Meeting notes"}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Agenda"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Action items"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}'::jsonb,
   true, NULL),
  ('22222222-2222-4222-8222-222222222222', NULL, 'Sprint retro', 'What went well, what did not, next steps',
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Sprint retrospective"}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"What went well"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"What to improve"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}'::jsonb,
   true, NULL),
  ('33333333-3333-4333-8333-333333333333', NULL, 'Spec', 'Problem, proposal, alternatives and open questions',
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Specification"}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Problem"}]},{"type":"paragraph"},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Proposal"}]},{"type":"paragraph"},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Open questions"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}'::jsonb,
   true, NULL),
  ('44444444-4444-4444-8444-444444444444', NULL, 'Decision record', 'Context, decision and consequences',
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Decision record"}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Context"}]},{"type":"paragraph"},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Decision"}]},{"type":"paragraph"},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Consequences"}]},{"type":"paragraph"}]}'::jsonb,
   true, NULL)
ON CONFLICT ("id") DO NOTHING;
