/** Shared by the server and the browser, so it must stay free of server imports. */
export const MAX_REFERENCES = 5;

export type ReferenceId = { kind: "ticket" | "page"; id: string };

/** A reference as shown to someone who may read it. `path` follows `/w/[ws]/`. */
export type ChatReference = ReferenceId & { label: string; detail: string; path: string };

/** What a chat is about: a ticket (`label` is its key) or a wiki page (`label` is its title). */
export type ChatSubject = ReferenceId & { label: string };

/** What the AI reads for a ticket or page chat, as shown to the reader. `cut` names what was shortened or left out. */
export type TicketContextView = { items: ChatReference[]; cut: string[]; commentsCut: boolean };

/** An attachment of a referenced ticket or page. */
export type ReferenceFile = { id: string; name: string; sizeBytes: number };
