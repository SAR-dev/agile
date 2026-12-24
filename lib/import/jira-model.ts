/** Source-independent Jira ticket shape shared by the CSV and REST readers. */

export type JiraSourceAuthor = { externalId?: string; displayName: string; email?: string };

export type JiraSourceComment = {
  externalId?: string;
  bodyJson: Record<string, unknown>;
  bodyText: string;
  author?: JiraSourceAuthor;
  createdAt?: string;
};

export type JiraSourceLink = {
  /** Our direction: blocks = this ticket blocks the target (unless reverse). */
  type: "blocks" | "relates" | "duplicates";
  targetKey: string;
  /** The target is the source of the relation, e.g. "is blocked by". */
  reverse?: boolean;
};

export type JiraSourceAttachment = { filename: string; bytes: Buffer };

export type JiraSourceSprint = {
  externalId: string;
  name: string;
  state: "active" | "closed" | "future";
  startDate?: string | null;
  endDate?: string | null;
  completeDate?: string | null;
  goal?: string | null;
};

export type JiraSourceTicket = {
  key: string;
  projectKey: string;
  number: number;
  summary: string;
  typeName: string;
  statusName: string;
  priorityName: string;
  /** Kept for the report; the CSV has no user ids, the REST source does. */
  assignee?: JiraSourceAuthor | null;
  reporter?: JiraSourceAuthor | null;
  created: string | null;
  updated: string | null;
  labels: string[];
  description?: string | null;
  /** Pre-converted rich text; preferred over `description` when set. */
  descriptionJson?: Record<string, unknown> | null;
  descriptionText?: string | null;
  comments: string[];
  /** Comment authors, timestamps and rich bodies when the source has them. */
  commentDetails?: JiraSourceComment[];
  links?: JiraSourceLink[];
  attachments?: JiraSourceAttachment[];
  sprintName: string | null;
  /** Set when the source exposes real sprint objects (Agile API). */
  sprintExternalId?: string | null;
  parentKey: string | null;
  storyPoints: number | null;
};

export type JiraReadResult = {
  projectKey: string;
  tickets: JiraSourceTicket[];
  sprints?: JiraSourceSprint[];
  warnings: { code: string; message: string; item?: string }[];
};
