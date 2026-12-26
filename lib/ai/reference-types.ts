/** Shared by the server and the browser, so it must stay free of server imports. */
export const MAX_REFERENCES = 5;

export type ReferenceId = { kind: "ticket" | "page"; id: string };

/** A reference as shown to someone who may read it. `path` follows `/w/[ws]/`. */
export type ChatReference = ReferenceId & { label: string; detail: string; path: string };
