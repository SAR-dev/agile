import "server-only";
import type { ReferenceScope } from "./chat-references";
import { buildPageContext } from "./page-context";
import type { ReferenceId } from "./reference-types";
import { buildTicketContext } from "./ticket-context";

/** What the AI reads for a chat about a ticket or a wiki page. */
export function buildSubjectContext(scope: ReferenceScope, subject: ReferenceId, cap?: number) {
  return subject.kind === "page" ? buildPageContext(scope, subject.id, cap) : buildTicketContext(scope, subject.id, cap);
}
