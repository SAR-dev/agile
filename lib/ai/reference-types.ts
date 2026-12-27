/** Shared by the server and the browser, so it must stay free of server imports. */
export const MAX_REFERENCES = 5;

export type ReferenceId = { kind: "ticket" | "page"; id: string };

/** A reference as shown to someone who may read it. `path` follows `/w/[ws]/`. */
export type ChatReference = ReferenceId & { label: string; detail: string; path: string };

/** What a chat is about. Wiki pages are not supported yet. */
export type ChatSubject = { kind: "ticket"; id: string; label: string };

/** What the AI reads for a ticket chat, as shown to the reader. `cut` names what was shortened or left out. */
export type TicketContextView = { items: ChatReference[]; cut: string[]; commentsCut: boolean };

/** An attachment of a referenced ticket or page. */
export type ReferenceFile = { id: string; name: string; sizeBytes: number };
