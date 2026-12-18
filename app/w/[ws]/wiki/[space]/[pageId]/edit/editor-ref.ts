"use client";

import type { Editor } from "@tiptap/react";

/** The editor ref is only read when content is inserted. */
export type EditorRef = React.RefObject<Editor | null>;
