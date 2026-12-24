import type { LinkableTicket } from "@/components/tickets/link-ticket-dialog";
import type { TicketPerson } from "@/components/tickets/pickers/types";

/** Fixture people for the showcase only — real screens pass workspace members. */
export const DEMO_PEOPLE: TicketPerson[] = [
  { id: "u1", name: "Rafi Sayed" },
  { id: "u2", name: "Ana Novak" },
  { id: "u3", name: "Kenji Tanaka" },
];

/** Fixture tickets for the showcase's link dialog. */
export const DEMO_LINK_TICKETS: LinkableTicket[] = [
  {
    id: "l1",
    projectKey: "ENG",
    number: 38,
    title: "Six-box code input with paste support",
    status: "in_progress",
    statusName: "In progress",
    category: "doing",
    type: "story",
    typeName: "Story",
    typeColor: "story",
  },
  {
    id: "l2",
    projectKey: "ENG",
    number: 41,
    title: "Rate limit the login code endpoint",
    status: "todo",
    statusName: "To do",
    category: "todo",
    type: "task",
    typeName: "Task",
    typeColor: "task",
  },
  {
    id: "l3",
    projectKey: "ENG",
    number: 44,
    title: "Recovery codes download is blank",
    status: "done",
    statusName: "Done",
    category: "done",
    type: "bug",
    typeName: "Bug",
    typeColor: "bug",
  },
];
