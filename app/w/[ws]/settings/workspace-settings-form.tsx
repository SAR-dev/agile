"use client";

import { useState } from "react";
import { toast } from "sonner";
import { updateWorkspaceSettingsAction } from "@/app/actions/workspaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Owner-editable workspace name; members see the same field read-only. */
export function WorkspaceSettingsForm({ slug, name, readOnly }: { slug: string; name: string; readOnly: boolean }) {
  const [value, setValue] = useState(name);

  const save = async () => {
    const result = await updateWorkspaceSettingsAction({ slug, name: value.trim() });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setValue(result.data.name);
    toast.success("Workspace settings saved");
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-1.5">
        <Label htmlFor="workspace-name">Workspace name</Label>
        <Input id="workspace-name" value={value} readOnly={readOnly} maxLength={80} onChange={(event) => setValue(event.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="workspace-slug">Slug</Label>
        <Input id="workspace-slug" value={slug} readOnly />
      </div>
      {!readOnly ? (
        <div className="sm:col-span-2 flex justify-end">
          <Button type="button" onClick={() => void save()} disabled={!value.trim()}>
            Save changes
          </Button>
        </div>
      ) : null}
    </div>
  );
}
