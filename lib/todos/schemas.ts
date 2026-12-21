import { z } from "zod";
import { todoSourceType } from "@/db/schema/enums";

const scope = z.object({ workspaceId: z.uuid() });
/** The document's structure is validated by the service (`checkTodoJson`). */
const bodyJson = z.record(z.string(), z.unknown());

/** `<UTC time with microseconds>_<id>` of the last item of the previous page. */
export const todoCursorSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z_[0-9a-f-]{36}$/);

export const listTodosSchema = scope.extend({ status: z.enum(["open", "done"]), cursor: todoCursorSchema.optional() });
export const createTodoSchema = scope.extend({ bodyJson });
export const updateTodoSchema = scope.extend({ todoId: z.uuid(), bodyJson });
export const setTodoDoneSchema = scope.extend({ todoId: z.uuid(), done: z.boolean() });
export const deleteTodoSchema = scope.extend({ todoId: z.uuid() });
export const addSourceTodoSchema = scope.extend({ sourceType: z.enum(todoSourceType.enumValues), sourceId: z.uuid() });
