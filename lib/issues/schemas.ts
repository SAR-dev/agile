import { z } from "zod";

export const projectKeySchema = z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/);
export const issueKeySchema = z.string().regex(/^[A-Z][A-Z0-9]*-\d+$/);

const scope = z.object({ workspaceId: z.uuid() });
const keyScope = scope.extend({ key: issueKeySchema });

const issueFields = z.object({
  title: z.string().min(1).max(255),
  type: z.enum(["epic", "story", "task", "bug", "subtask"]),
  priority: z.enum(["highest", "high", "medium", "low", "lowest"]),
  status: z.enum(["todo", "in_progress", "done"]),
  assigneeId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  sprintId: z.uuid().nullable(),
  labelIds: z.array(z.uuid()),
  estimate: z.number().finite().min(0).max(99999),
  dueDate: z.iso.date().nullable(),
  description: z.string().max(20000).nullable(),
  descriptionJson: z.record(z.string(), z.unknown()).nullable(),
});

export const createIssueSchema = scope
  .extend({ projectKey: projectKeySchema })
  .extend(issueFields.partial().extend({ title: issueFields.shape.title }).shape);

export const updateIssueSchema = keyScope.extend(issueFields.partial().shape);

export const setStatusSchema = keyScope.extend({ status: issueFields.shape.status });
export const archiveIssueSchema = keyScope;
export const watcherSchema = keyScope;
export const labelMutationSchema = keyScope.extend({ labelId: z.uuid() });

export const linkRelation = z.enum(["blocks", "is blocked by", "relates to", "duplicates", "is duplicated by"]);
export const linkIssueSchema = keyScope.extend({ targetKey: issueKeySchema, relation: linkRelation });
export const unlinkIssueSchema = keyScope.extend({ targetId: z.uuid(), relation: linkRelation });
export const searchIssuesSchema = scope.extend({ query: z.string().max(100).default("") });

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
