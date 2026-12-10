-- Two more built-in page templates (global, workspace_id null), complementing
-- the originals from 0004_builtin_templates.sql (Meeting notes, Sprint retro,
-- Spec, Decision record). Names/descriptions stay in English like other seeded
-- content; users localize their own templates.
INSERT INTO "page_templates" ("workspace_id", "name", "description", "content_json", "is_builtin", "created_by") VALUES
  (NULL, 'How-to guide', 'Step-by-step instructions for a task.', $${
    "type": "doc",
    "content": [
      {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Prerequisites"}]},
      {"type": "paragraph", "content": [{"type": "text", "text": "What you need before you start."}]},
      {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Steps"}]},
      {"type": "orderedList", "content": [
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "First step"}]}]},
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Second step"}]}]},
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Third step"}]}]}
      ]}
    ]
  }$$::jsonb, true, NULL),
  (NULL, 'Release notes', 'Highlights and changes for a release.', $${
    "type": "doc",
    "content": [
      {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Highlights"}]},
      {"type": "bulletList", "content": [
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "The headline change"}]}]}
      ]},
      {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Changes"}]},
      {"type": "bulletList", "content": [
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "A notable improvement or fix"}]}]}
      ]}
    ]
  }$$::jsonb, true, NULL);
--> statement-breakpoint
