"use client";

import type { Editor } from "@tiptap/react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { fetchLinkEmbedAction, updateTemplateAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import { useMemberSearch } from "@/components/wiki/editor/use-member-search";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/tickets/description";

type TemplateEditorClientProps = {
  workspaceId: string;
  backHref: string;
  template: { id: string; name: string; description: string; contentJson: Record<string, unknown> | null };
};

/** Author a workspace template with the page editor and save it explicitly. */
export function TemplateEditorClient({ workspaceId, backHref, template }: TemplateEditorClientProps) {
  const searchMembers = useMemberSearch(workspaceId);
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const [name, setName] = React.useState(template.name);
  const [description, setDescription] = React.useState(template.description);
  const [saving, setSaving] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const editorRef = React.useRef<Editor | null>(null);

  const save = async () => {
    if (saving) return;
    const current = editorRef.current;
    setSaving(true);
    const result = await updateTemplateAction({
      workspaceId,
      templateId: template.id,
      name: name.trim(),
      description: description.trim() || null,
      contentJson: current ? plainEditorJson(current) : template.contentJson,
    });
    setSaving(false);
    if (!result.ok) {
      const fields = result.error?.fields ?? {};
      setFieldErrors(fields);
      if (Object.keys(fields).length === 0) {
        toast.error(result.error?.message ?? terr("internal"));
      } else {
        setTimeout(() => document.getElementById(fields.name ? "template-edit-name" : "template-edit-description")?.focus(), 0);
      }
      return;
    }
    setFieldErrors({});
    toast.success(t("templateSaved"));
    router.refresh();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-5">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href={backHref}>
            <ArrowLeft className="size-4" /> {tc("back")}
          </Link>
        </Button>
        <span className="text-base font-semibold">{t("editTemplateTitle")}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="template-edit-name">{t("templateName")}</Label>
          <Input
            id="template-edit-name"
            value={name}
            maxLength={120}
            disabled={saving}
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? "template-edit-name-error" : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setFieldErrors((prev) => ({ ...prev, name: "" }));
            }}
          />
          <p id="template-edit-name-error" role={fieldErrors.name ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
            {fieldErrors.name ?? ""}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="template-edit-description">{t("description")}</Label>
          <Input
            id="template-edit-description"
            value={description}
            maxLength={500}
            disabled={saving}
            aria-invalid={fieldErrors.description ? true : undefined}
            aria-describedby={fieldErrors.description ? "template-edit-description-error" : undefined}
            onChange={(event) => {
              setDescription(event.target.value);
              setFieldErrors((prev) => ({ ...prev, description: "" }));
            }}
          />
          <p
            id="template-edit-description-error"
            role={fieldErrors.description ? "alert" : undefined}
            className="min-h-4 text-xs text-destructive"
          >
            {fieldErrors.description ?? ""}
          </p>
        </div>
      </div>
      <PageEditor
        onSearchMembers={searchMembers}
        onFetchLinkEmbed={async (url) => {
          const result = await fetchLinkEmbedAction({ url });
          return result.ok ? result.data : null;
        }}
        editable={!saving}
        content={(template.contentJson ?? undefined) as EditorJson | undefined}
        onReady={(current) => {
          editorRef.current = current;
        }}
        toolbarRight={
          <Button size="sm" disabled={saving || !name.trim()} onClick={() => void save()}>
            {t("saveChanges")}
          </Button>
        }
      />
    </div>
  );
}
