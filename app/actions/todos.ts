"use server";

import { getLocale } from "next-intl/server";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import {
  addSourceTodoSchema,
  createTodoSchema,
  deleteTodoSchema,
  listTodosSchema,
  setTodoDoneSchema,
  updateTodoSchema,
} from "@/lib/todos/schemas";
import { addSourceTodo, createTodo, deleteTodo, listTodos, setTodoDone, updateTodo } from "@/lib/todos/service";
import { defineAction } from "./_define";
import { refreshWorkspacePages } from "./_result";

/** Any member may keep a list; the service limits every query to the caller's own rows. */
const member = (ctx: Ctx, data: { workspaceId: string }) => assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
const workspaceId = (data: { workspaceId: string }) => data.workspaceId;

export const listTodosAction = defineAction({
  name: "todos.list",
  schema: listTodosSchema,
  authorize: member,
  workspaceId,
  run: (ctx, data) => listTodos(ctx, data.workspaceId, data),
});

export const createTodoAction = defineAction({
  name: "todos.create",
  schema: createTodoSchema,
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const todo = await createTodo(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return todo;
  },
});

export const updateTodoAction = defineAction({
  name: "todos.update",
  schema: updateTodoSchema,
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const todo = await updateTodo(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return todo;
  },
});

export const setTodoDoneAction = defineAction({
  name: "todos.setDone",
  schema: setTodoDoneSchema,
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await setTodoDone(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return result;
  },
});

export const deleteTodoAction = defineAction({
  name: "todos.delete",
  schema: deleteTodoSchema,
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await deleteTodo(ctx, data.workspaceId, data.todoId);
    refreshWorkspacePages();
    return result;
  },
});

export const addSourceTodoAction = defineAction({
  name: "todos.addFromSource",
  schema: addSourceTodoSchema,
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const locale = await getLocale().catch(() => "en");
    const result = await addSourceTodo(ctx, data.workspaceId, data, locale);
    if (result.created) refreshWorkspacePages();
    return result;
  },
});
