import { z } from "zod";
import {
  completeSprintBodySchema,
  createProjectBodySchema,
  createSprintBodySchema,
  createTicketBodySchema,
  createTokenBodySchema,
  setStatusBodySchema,
  updateTicketBodySchema,
} from "./schemas";

const bearerAuth = {
  bearerAuth: {
    type: "http",
    scheme: "bearer",
    description: "API token (`agt_…`) scoped to one workspace. `read` tokens can only read; `write` tokens can read and mutate.",
  },
} as const;

function body(schema: z.ZodType) {
  return {
    required: true,
    content: { "application/json": { schema: z.toJSONSchema(schema) } },
  };
}

function operation(summary: string, extra: Record<string, unknown> = {}) {
  return {
    summary,
    security: [{ bearerAuth: [] }],
    responses: {
      "200": { description: "OK" },
      "400": { description: "Validation failed ({ error: { code, message, fields } })" },
      "401": { description: "Missing or invalid token" },
      "403": { description: "Scope or role forbids the action" },
      "404": { description: "Not found (including other workspaces)" },
      "409": { description: "Conflict" },
      "429": { description: "Rate limited (300/min per token)" },
    },
    ...extra,
  };
}

const ws = "/workspaces/{ws}";

export function buildOpenApi() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Agile API",
      version: "1.0.0",
      description:
        "Workspace-scoped REST API. Authenticate with `Authorization: Bearer agt_…`. Tokens are created by workspace owners in Settings → API tokens and scoped to read and/or write.",
    },
    servers: [{ url: "/api/v1" }],
    components: { securitySchemes: bearerAuth },
    paths: {
      [`${ws}/projects`]: {
        get: operation("List projects"),
        post: operation("Create a project", { requestBody: body(createProjectBodySchema) }),
      },
      [`${ws}/projects/{key}`]: {
        get: operation("Get a project"),
      },
      [`${ws}/projects/{key}/tickets`]: {
        get: operation(
          "List tickets with filters (status, type, category, assignee, sprint, label, release, component, parent, priorities, blocked, open, dueFrom/dueTo/dueBefore, search/q, limit, before rank with optional beforeId to break ties)",
        ),
        post: operation("Create an ticket", { requestBody: body(createTicketBodySchema) }),
      },
      [`${ws}/tickets/{ticketKey}`]: {
        get: operation("Get one ticket with full detail"),
        patch: operation("Partially update an ticket", { requestBody: body(updateTicketBodySchema) }),
        delete: operation("Archive an ticket"),
      },
      [`${ws}/tickets/{ticketKey}/status`]: {
        post: operation("Transition an ticket's status", { requestBody: body(setStatusBodySchema) }),
      },
      [`${ws}/projects/{key}/sprints`]: {
        get: operation("List sprints"),
        post: operation("Create a sprint", { requestBody: body(createSprintBodySchema) }),
      },
      [`${ws}/projects/{key}/sprints/{sprintId}/start`]: {
        post: operation("Start a sprint"),
      },
      [`${ws}/projects/{key}/sprints/{sprintId}/complete`]: {
        post: operation("Complete a sprint", { requestBody: body(completeSprintBodySchema) }),
      },
      [`${ws}/search`]: {
        get: operation("Search tickets and pages (full text + JQL-lite in `q`)"),
      },
      [`${ws}/wiki/spaces`]: {
        get: operation("List wiki spaces visible to the token owner"),
      },
      [`${ws}/wiki/spaces/{space}/pages`]: {
        get: operation("List a space's page tree"),
      },
      [`${ws}/wiki/spaces/{space}/pages/{pageId}`]: {
        get: operation("Get one published page"),
      },
      [`${ws}/tokens`]: {
        get: operation("List API tokens (owners, write scope)"),
        post: operation("Mint an API token; plaintext returned once as `plainToken`", { requestBody: body(createTokenBodySchema) }),
      },
      [`${ws}/tokens/{id}`]: {
        delete: operation("Revoke an API token (immediate, audited)"),
      },
    },
  };
}
