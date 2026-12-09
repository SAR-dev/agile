/** Source-independent shapes the Confluence writer consumes. */

export type ImportAuthor = { email?: string; displayName: string };

export type NormalizedVersion = {
  number: number;
  title: string;
  contentJson: Record<string, unknown>;
  author: ImportAuthor;
  message: string | null;
  createdAt: Date;
};

export type NormalizedComment = {
  externalId: string;
  parentExternalId: string | null;
  bodyJson: Record<string, unknown>;
  bodyText: string;
  author: ImportAuthor;
  createdAt: Date;
};

export type NormalizedAttachment = { id?: string; filename: string; bytes: Buffer };

export type NormalizedPage = {
  externalId: string;
  title: string;
  parentExternalId: string | null;
  versions: NormalizedVersion[];
  comments: NormalizedComment[];
  attachments: NormalizedAttachment[];
};

export type NormalizedSpace = { key: string; name: string; description?: string | null };
