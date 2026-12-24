/**
 * Ticket read paths, split by concern: batch-loading context
 * (read-model-context.ts), detail assembly (read-model-detail.ts) and
 * list reads (read-model-list.ts). This module is the public surface.
 */
export { buildDetail, getByKey, listEvents, listEventsPage, writeEvent } from "./read-model-detail";
export { countTickets, listDeletedTickets, listTickets, listTicketsPage } from "./read-model-list";
