"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { createPlaceAction, setPlaceArchivedAction, updatePlaceAction } from "@/app/actions/places";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActionFeedback } from "@/lib/client/use-action-feedback";
import type { PlaceView } from "@/lib/places/types";
import { cn } from "@/lib/utils";

type Fields = { name: string; capacity: number | null; note: string | null };

function PlaceForm({
  idPrefix,
  place,
  busy,
  submitLabel,
  onSubmit,
  children,
}: {
  idPrefix: string;
  place?: PlaceView;
  busy: boolean;
  submitLabel: string;
  onSubmit: (fields: Fields) => Promise<boolean>;
  children?: React.ReactNode;
}) {
  const t = useTranslations("places");
  const [name, setName] = React.useState(place?.name ?? "");
  const [capacity, setCapacity] = React.useState(place?.capacity?.toString() ?? "");
  const [note, setNote] = React.useState(place?.note ?? "");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    const saved = await onSubmit({ name: name.trim(), capacity: capacity ? Number(capacity) : null, note: note.trim() || null });
    // The add form empties for the next place; a row keeps what was saved.
    if (saved && !place) {
      setName("");
      setCapacity("");
      setNote("");
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-name`}>{t("name")}</Label>
        <Input id={`${idPrefix}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required className="w-48" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-capacity`}>{t("capacity")}</Label>
        <Input
          id={`${idPrefix}-capacity`}
          type="number"
          min={1}
          max={10000}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          className="w-24"
        />
      </div>
      <div className="grid min-w-40 flex-1 gap-1.5">
        <Label htmlFor={`${idPrefix}-note`}>{t("note")}</Label>
        <Input id={`${idPrefix}-note`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </div>
      <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>
        {submitLabel}
      </Button>
      {children}
    </form>
  );
}

/** Owner-managed places: add, edit, archive and restore. Members read the list. */
export function PlacesClient({ workspaceId, places, canManage }: { workspaceId: string; places: PlaceView[]; canManage: boolean }) {
  const t = useTranslations("places");
  const router = useRouter();
  const { pending, run } = useActionFeedback();
  const refresh = () => router.refresh();

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      {places.length === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> : null}
      <ul className="divide-y divide-border">
        {places.map((place) => (
          <li key={place.id} className={cn("py-2", place.archived && "opacity-60")}>
            {canManage && !place.archived ? (
              <PlaceForm
                idPrefix={`place-${place.id}`}
                place={place}
                busy={pending}
                submitLabel={t("save")}
                onSubmit={async (fields) =>
                  (
                    await run(() => updatePlaceAction({ workspaceId, placeId: place.id, ...fields }), {
                      success: t("saved"),
                      onSuccess: refresh,
                    })
                  ).ok
                }
              >
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    void run(() => setPlaceArchivedAction({ workspaceId, placeId: place.id, archived: true }), {
                      success: t("archivedToast"),
                      onSuccess: refresh,
                    })
                  }
                >
                  {t("archive")}
                </Button>
              </PlaceForm>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-medium">{place.name}</span>
                {place.capacity ? <span>{t("seats", { count: place.capacity })}</span> : null}
                {place.note ? <span className="text-muted-foreground">{place.note}</span> : null}
                {place.archived ? <span className="text-xs text-muted-foreground">{t("archived")}</span> : null}
                {canManage ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      void run(() => setPlaceArchivedAction({ workspaceId, placeId: place.id, archived: false }), {
                        success: t("restoredToast"),
                        onSuccess: refresh,
                      })
                    }
                  >
                    {t("restore")}
                  </Button>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
      {canManage ? (
        <div className="border-t border-border pt-3">
          <PlaceForm
            idPrefix="place-new"
            busy={pending}
            submitLabel={t("add")}
            onSubmit={async (fields) =>
              (await run(() => createPlaceAction({ workspaceId, ...fields }), { success: t("added"), onSuccess: refresh })).ok
            }
          />
        </div>
      ) : null}
    </section>
  );
}
