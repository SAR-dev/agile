/**
 * Wiki domain barrel. Implementation lives in `./spaces`, `./pages`,
 * `./drafts`, `./versions`, `./templates` and `./page-comments`, with shared
 * lookups in `./shared`; this file preserves the original import path
 * (`@/lib/wiki/service`) for existing callers.
 */
export { discardDraft, getDraft, publish, saveDraft } from "./drafts";
export { addPageComment, deletePageComment, listPageComments, resolvePageComment, updatePageComment } from "./page-comments";
export {
  archivePage,
  createPage,
  getPage,
  issueBacklinks,
  listMyDrafts,
  listTree,
  movePage,
  recentPages,
  renamePage,
  restorePage,
  starredSpaceIds,
} from "./pages";
export {
  archiveSpace,
  createSpace,
  getSpace,
  listSpaces,
  removeSpaceMember,
  restoreSpace,
  setSpaceMember,
  updateSpace,
} from "./spaces";
export { createTemplate, listTemplates } from "./templates";
export type {
  DraftView,
  MyDraftView,
  PageBacklinkView,
  PageCommentView,
  PageNode,
  PageView,
  PublishResult,
  RecentPageView,
  RelatedIssue,
  SpaceDetail,
  SpaceMemberView,
  SpaceView,
  TemplateView,
  VersionDetail,
  VersionView,
} from "./types";
export { getVersion, listVersions, restoreVersion } from "./versions";
