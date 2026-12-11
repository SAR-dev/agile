"use client";

import type { Editor } from "@tiptap/react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateTemplateAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/issues/description";

type TemplateEditorClientProps = {
  workspaceId: string;
  backHref: string;
  template: { id: string; name: string; description: string; contentJson: Record<string, unknown> | null };
};

/** Author a workspace template with the page editor and save it explicitly. */
export function TemplateEditorClient({ workspaceId, backHref, template }: TemplateEditorClientProps) {
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const [name, setName] = React.useState(template.name);
  const [description, setDescription] = React.useState(template.description);
  const [saving, setSaving] = React.useState(false);
  const editorRef = React.useRef<Editor | null>(null);

  const save = async () => {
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
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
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
          <Input id="template-edit-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="template-edit-description">{t("description")}</Label>
          <Input
            id="template-edit-description"
            value={description}
            maxLength={500}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
      </div>
      <PageEditor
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
