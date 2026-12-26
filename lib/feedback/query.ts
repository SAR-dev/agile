import type { z } from "zod";
import { listPostsSchema } from "./schemas";

export type ListQuery = z.output<typeof listPostsSchema>;

/** The list filters from the URL. A bad value falls back to its default instead of failing the page. */
export function parseListQuery(params: Record<string, string | string[] | undefined>): ListQuery {
  const shape = listPostsSchema.shape;
  const one = (key: string) => (typeof params[key] === "string" ? params[key] : undefined);
  const page = one("page");
  return {
    kind: shape.kind.safeParse(one("kind")).data,
    status: shape.status.safeParse(one("status")).data,
    sort: shape.sort.safeParse(one("sort")).data ?? "votes",
    page: shape.page.safeParse(page ? Number(page) : undefined).data ?? 1,
  };
}

/** The list URL for a query, leaving defaults out. */
export function listHref({ kind, status, sort, page }: Partial<ListQuery>): string {
  const params = new URLSearchParams();
  if (kind) params.set("kind", kind);
  if (status) params.set("status", status);
  if (sort && sort !== "votes") params.set("sort", sort);
  if (page && page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `/feedback?${search}` : "/feedback";
}
