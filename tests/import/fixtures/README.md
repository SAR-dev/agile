# Import demo fixtures

Generated files. Do not edit them by hand; regenerate with:

```bash
pnpm import:fixtures --size small --seed 42
```

- `demo/small/` is committed and used as the golden dataset (determinism is asserted by `tests/import/fixtures.test.ts`).
- `demo/medium/` and `demo/large/` are generated on demand and gitignored.
- `jira/` holds Jira REST v3 shapes (project, tickets with ADF bodies, sprints) plus a CSV export.
- `confluence/` holds Confluence REST shapes with storage-format page bodies and versions.
- `manifest.json` is the oracle: expected counts, samples and the traps deliberately included in the data.

The data is synthetic ("Demo Corp"); it contains no real people or customer content. The mock Atlassian server (`tests/import/mock-atlassian/server.ts`) serves this directory over the real REST paths.
