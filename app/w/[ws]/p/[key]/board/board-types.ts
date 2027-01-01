import type { StatusCategory } from "@/components/ui/lozenge";
import type { Priority } from "@/components/ui/ticket-meta";
import type { CardGitStatus } from "@/lib/devlinks/card-status";
import type { ParamRecord } from "@/lib/search-params";
import type { TransitionRule } from "@/lib/workspaces/transition-rules";
import type { BoardFilters, BoardPerson } from "./board-toolbar-client";

export type TicketView = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeName: string;
  typeColor: string;
  typeParentRule: "none" | "epic_child" | "subtask" | "any";
  status: string;
  statusName: string;
  category: StatusCategory;
  priority: Priority;
  assignee: BoardPerson | null;
  /** Some transitions are only for the reporter. */
  reporterId?: string;
  points: number;
  labels: string[];
  epicTitle: string;
  blocked: boolean;
  /** PR/MR icon on the card; null when the ticket has none worth showing. */
  gitStatus: CardGitStatus | null;
  /** Checklist rollup (B11) shown as the n/m chip on the card. */
  checklistDone: number;
  checklistTotal: number;
  /** Fractional index inside its column; persisted on drag so reorders survive a reload. */
  rank: string | null;
  /** Save marker: a submitted move is refused if the ticket changed since. */
  updatedAt: string;
};

export type BoardContentProps = {
  workspaceId: string;
  workspaceSlug: string;
  projectId: string;
  projectKey: string;
  tickets: TicketView[];
  statuses: { key: string; name: string; category: StatusCategory }[];
  /** Status transition rules; cards cannot be dropped where these refuse the move. */
  transitions?: TransitionRule[];
  people: BoardPerson[];
  labels: { id: string; name: string }[];
  ticketTypes: { key: string; name: string }[];
  currentUserId: string;
  /** Whether the caller may create tickets here (`ticket:create`); hides the column create buttons. */
  canCreate: boolean;
  /** Server-side total matching the loaded window (A2a honest counts). */
  totalTickets?: number;
  initialSelectedKey: string | null;
  hasActiveSprint: boolean;
  initialFilters: BoardFilters;
  savedViews: { id: string; name: string; mine: boolean; params: ParamRecord }[];
};
