import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { TodosClient } from "@/components/todos/todos-client";
import { getCtx } from "@/lib/permissions/ctx";
import { findTodo, listTodos } from "@/lib/todos/service";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TodosPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  /** `?edit=<id>` is the "Edit" link of the "Add to to-do" toast. */
  searchParams: Promise<{ edit?: string | string[] }>;
}) {
  const [{ ws }, { edit }] = await Promise.all([params, searchParams]);
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav, open, done] = await Promise.all([
    getTranslations("todos"),
    getTranslations("nav"),
    listTodos(ctx, workspace.id, { status: "open" }),
    listTodos(ctx, workspace.id, { status: "done" }),
  ]);

  // The linked item may be older than the first page, so it is added to the list here.
  const linked = typeof edit === "string" && UUID_RE.test(edit) ? await findTodo(ctx, workspace.id, edit) : null;
  const editing = linked && linked.doneAt === null ? linked : null;
  const openPage = editing && !open.items.some((item) => item.id === editing.id) ? { ...open, items: [...open.items, editing] } : open;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("todos")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={t("meta")} />
        {/* Keyed by workspace so switching workspaces never carries a list across. */}
        <TodosClient
          key={`${workspace.id}:${editing?.id ?? ""}`}
          workspaceId={workspace.id}
          initialOpen={openPage}
          initialDone={done}
          editId={editing?.id}
        />
      </div>
    </>
  );
}
