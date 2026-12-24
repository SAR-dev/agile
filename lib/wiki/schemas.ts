import { z } from "zod";
import { checkContentJson } from "@/lib/editor/validate-content";
import { labelProblem, normalizeLabel } from "./label-format";

/**
 * Wiki content is a TipTap document written by the browser and therefore
 * untrusted (golden rule 5): drafts, publishes and template content must pass
 * the same structural checks as ticket descriptions before they are stored.
 */
export const wikiContentJsonSchema = z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
  // `pageLink` and the macros are wiki-only: ticket descriptions and comments never allow them.
  const problem = checkContentJson(value, { label: "Page", extraNodeTypes: ["pageLink", "tocMacro", "childPagesMacro"] });
  if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["contentJson"] });
});

/** A page label: trimmed, lowercase, 1-50 characters (see label-format.ts). */
export const pageLabelSchema = z
  .string()
  .transform(normalizeLabel)
  .superRefine((label, ctx) => {
    const problem = labelProblem(label);
    if (problem)
      ctx.addIssue({
        code: "custom",
        message: `Label is ${problem === "empty" ? "required" : problem === "tooLong" ? "too long" : "invalid"}`,
      });
  });

export const spaceKeySchema = z.string().regex(/^[A-Z][A-Z0-9]{0,9}$/);
export const spaceMemberAccessSchema = z.enum(["view", "edit", "admin"]);
export const defaultAccessSchema = z.enum(["none", "view", "edit"]);

export const scope = z.object({ workspaceId: z.uuid() });
export const spaceScope = scope.extend({ spaceKey: spaceKeySchema });
const pageScope = spaceScope.extend({ pageId: z.uuid() });

export const setPageOwnerSchema = pageScope.extend({ ownerId: z.uuid().nullable() });
export const verifyPageSchema = pageScope.extend({ reviewDueOn: z.iso.date().nullable().optional() });
export const clearPageVerificationSchema = pageScope;
export const nudgeStalePageSchema = pageScope;
export const togglePageWatchSchema = pageScope;
export const toggleSpaceWatchSchema = spaceScope;

export const createSpaceFields = z.object({
  key: spaceKeySchema,
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable().default(null),
});
export const updateSpaceFields = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  icon: z.string().max(16).nullable().optional(),
  defaultAccess: defaultAccessSchema.optional(),
});
export const createPageFields = z.object({
  title: z.string().min(1).max(255),
  parentId: z.uuid().nullable().default(null),
});
export const movePageFields = z.object({
  parentId: z.uuid().nullable(),
  /** Sibling to insert before; null means end of the list. */
  beforeId: z.uuid().nullable().default(null),
});
export const saveDraftFields = z.object({
  title: z.string().min(1).max(255),
  contentJson: wikiContentJsonSchema,
  baseVersionId: z.uuid().nullable().default(null),
});
export const publishFields = z.object({
  title: z.string().min(1).max(255),
  contentJson: wikiContentJsonSchema,
  message: z.string().max(500).nullable().default(null),
  /** Version the draft started from; used as the three-way merge base. */
  baseVersionId: z.uuid().nullable().default(null),
  /** Atomically take the incoming content wholesale instead of merging with the current version. */
  force: z.boolean().default(false),
});
export const anchorSchema = z.object({ from: z.number().int().min(0), to: z.number().int().min(0), quote: z.string().max(1000) });
export const pageCommentFields = z.object({
  parentCommentId: z.uuid().nullable().default(null),
  bodyText: z.string().min(1).max(10000),
  bodyJson: z.record(z.string(), z.unknown()).nullable().default(null),
  anchor: anchorSchema.nullable().default(null),
  attachmentIds: z.array(z.uuid()).max(20).default([]),
});
export const createTemplateFields = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable().default(null),
  contentJson: wikiContentJsonSchema.nullable().default(null),
});

export const createSpaceSchema = scope.extend(createSpaceFields.shape);
export const updateSpaceSchema = spaceScope.extend(updateSpaceFields.shape);
export const setSpaceMemberSchema = spaceScope.extend({ userId: z.uuid(), access: spaceMemberAccessSchema });
export const removeSpaceMemberSchema = spaceScope.extend({ userId: z.uuid() });
export const archiveSpaceSchema = spaceScope;

export const createPageSchema = spaceScope.extend(createPageFields.shape);
export const renamePageSchema = pageScope.extend({ title: z.string().min(1).max(255) });
export const setPagePermissionsSchema = pageScope.extend({
  inheritSpaceAccess: z.boolean(),
  grants: z
    .array(z.object({ userId: z.uuid(), access: z.enum(["view", "edit"]) }))
    .max(200)
    .default([]),
});
export const listPageLabelsSchema = pageScope;
export const addPageLabelSchema = pageScope.extend({ label: pageLabelSchema });
export const removePageLabelSchema = pageScope.extend({ label: pageLabelSchema });
/** Space-wide label management (admins): rename every use in the space, or delete the label there. */
export const renamePageLabelSchema = spaceScope.extend({ from: pageLabelSchema, to: pageLabelSchema });
export const deletePageLabelSchema = spaceScope.extend({ label: pageLabelSchema });
/** Label browse view: no label lists the space's labels, a label lists its pages. */
export const listSpaceLabelsSchema = spaceScope;
export const listPagesByLabelSchema = spaceScope.extend({ label: pageLabelSchema });
export const togglePageReactionSchema = pageScope.extend({ emoji: z.string().trim().min(1).max(16) });
export const movePageSchema = pageScope.extend(movePageFields.shape);
/** Lazy page tree (large spaces): children of one page, or the branch down to one page. */
export const treeChildrenSchema = spaceScope.extend({ parentId: z.uuid() });
export const treeBranchSchema = pageScope;
export const moveTargetsSchema = pageScope;
export const archivePageSchema = pageScope;
export const restorePageSchema = pageScope;
/** Link an ticket to a page from the reading view. */
export const linkPageTicketSchema = pageScope.extend({ ticketKey: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,9}-\d{1,9}$/) });

export const saveDraftSchema = pageScope.extend(saveDraftFields.shape);
export const discardDraftSchema = pageScope;
export const listDraftsSchema = pageScope;
export const publishSchema = pageScope.extend(publishFields.shape);
export const restoreVersionSchema = pageScope.extend({ versionNumber: z.number().int().min(1).max(100000) });
export const publishDraftSchema = pageScope.extend({ authorId: z.uuid() });

export const pageCommentSchema = pageScope.extend(pageCommentFields.shape);
export const updatePageCommentSchema = pageScope.extend({
  commentId: z.uuid(),
  bodyText: z.string().min(1).max(10000),
  bodyJson: z.record(z.string(), z.unknown()).nullable().default(null),
});
export const deletePageCommentSchema = pageScope.extend({ commentId: z.uuid() });
export const listPageCommentsSchema = pageScope.extend({ cursor: z.string().max(512).nullish(), commentId: z.uuid().optional() });
export const resolvePageCommentSchema = pageScope.extend({ commentId: z.uuid(), resolved: z.boolean() });
export const pinPageCommentSchema = pageScope.extend({ commentId: z.uuid(), pinned: z.boolean() });
export const togglePageCommentReactionSchema = pageScope.extend({ commentId: z.uuid(), emoji: z.string().min(1).max(16) });

export const updateTemplateFields = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  contentJson: wikiContentJsonSchema.nullable().optional(),
});
export const createTemplateFromPageFields = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable().default(null),
  /** The editor's current content, captured by the save-as-template dialog. */
  contentJson: wikiContentJsonSchema,
});

export const createTemplateSchema = scope.extend(createTemplateFields.shape);
export const updateTemplateSchema = scope.extend({ templateId: z.uuid(), ...updateTemplateFields.shape });
export const deleteTemplateSchema = scope.extend({ templateId: z.uuid() });
export const createTemplateFromPageSchema = pageScope.extend(createTemplateFromPageFields.shape);
export const ticketBacklinksSchema = scope.extend({ ticketId: z.uuid() });
export const fetchLinkEmbedSchema = z.object({ url: z.string().trim().min(1).max(2048) });
/** Page-link picker: one workspace, a free-text term (the service caps the length). */
export const pageLinkSearchSchema = scope.extend({ query: z.string().max(200).default("") });
/** Labels for page links already in a document, resolved in one batched call. */
export const pageLinkResolveSchema = scope.extend({ ids: z.array(z.uuid()).min(1).max(500) });
/** Wiki-wide page search behind the home dialog (full-text, ACL-filtered by the service). */
export const wikiSearchSchema = scope.extend({ query: z.string().max(200).default("") });

export type CreateSpaceInput = z.input<typeof createSpaceFields>;
export type UpdateSpaceInput = z.input<typeof updateSpaceFields>;
export type CreatePageInput = z.input<typeof createPageFields>;
export type MovePageInput = z.input<typeof movePageFields>;
export type SaveDraftInput = z.input<typeof saveDraftFields>;
export type PublishInput = z.input<typeof publishFields>;
export type PageCommentInput = z.input<typeof pageCommentFields>;
export type CreateTemplateInput = z.input<typeof createTemplateFields>;
export type UpdateTemplateInput = z.input<typeof updateTemplateFields>;
export type CreateTemplateFromPageInput = z.input<typeof createTemplateFromPageFields>;
