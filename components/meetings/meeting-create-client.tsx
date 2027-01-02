"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createMeetingAction } from "@/app/actions/meetings";
import { checkAvailabilityAction } from "@/app/actions/people";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { followUpFormValues } from "./follow-up";
import { emptyMeetingFormValues, MeetingForm, type MeetingFormValues, meetingFieldsPayload, repeatPayload } from "./meeting-form";
import type { PlaceOption } from "./meeting-place-field";

type Props = {
  ws: string;
  workspaceId: string;
  /** Preselected project tag ("" for none). */
  defaultProjectKey: string;
  /** Projects the viewer can tag the meeting with. */
  projects: { key: string; name: string }[];
  /** Today in the signed-in user's zone, so the server render and hydration agree on the default date. */
  today: string;
  /** Spaces the viewer can create pages in (for the agenda page); never empty on this page. */
  spaces: { key: string; name: string }[];
  members: { id: string; name: string }[];
  /** Places open for booking. */
  places?: PlaceOption[];
  /** The signed-in creator, preselected as an attendee. */
  creatorId: string;
  /** "Create next": the meeting whose details prefill the form. */
  source?: MeetingDetailView;
};

/** The new-meeting page body: the shared form, then on to the saved meeting (agenda page auto-created in the chosen space; project tag optional). */
export function MeetingCreateClient({
  ws,
  workspaceId,
  defaultProjectKey,
  projects,
  today,
  spaces,
  members,
  places = [],
  creatorId,
  source,
}: Props) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  // The agenda space used last time in this workspace, if the viewer can still write there.
  const storageKey = `meeting-space:${workspaceId}`;
  const [lastSpace, setLastSpace] = React.useState<string | null>(null);
  React.useEffect(() => {
    try {
      setLastSpace(window.localStorage.getItem(storageKey));
    } catch {
      // Storage can be blocked; the first space is the default then.
    }
  }, [storageKey]);
  // A follow-up stays in the source agenda's space; otherwise the last used one.
  const preferred = source?.agenda?.spaceKey ?? lastSpace;
  const spaceKey = spaces.find((space) => space.key === preferred)?.key ?? spaces[0]?.key ?? "";
  const initial = React.useMemo(
    () =>
      source
        ? followUpFormValues(source, { spaceKey, today, members, projects, places })
        : emptyMeetingFormValues(spaceKey, today, defaultProjectKey, creatorId),
    [source, spaceKey, today, members, projects, places, defaultProjectKey, creatorId],
  );

  const submit = async (values: MeetingFormValues) => {
    if (busy || !values.spaceKey) return;
    setBusy(true);
    try {
      const result = await createMeetingAction({
        workspaceId,
        spaceKey: values.spaceKey,
        ...meetingFieldsPayload(values),
        placeId: values.placeId || undefined,
        previousMeetingId: source?.id,
        repeat: repeatPayload(values),
      });
      if (!result.ok) {
        toast.error(result.error.message);
        setBusy(false);
        return;
      }
      try {
        window.localStorage.setItem(storageKey, values.spaceKey);
      } catch {
        // Only a convenience: the meeting is already saved.
      }
      toast.success(t("created"));
      // Stay busy while the navigation runs, so a second click cannot create a duplicate.
      router.push(`/w/${ws}/meetings/${result.data.id}`);
    } catch {
      toast.error(t("createFailed"));
      setBusy(false);
    }
  };

  return (
    <MeetingForm
      idPrefix="meeting"
      mode="create"
      initial={initial}
      members={members}
      spaces={spaces}
      projects={projects}
      places={places}
      repeatable={!source}
      checkAvailability={async (slot) => {
        const result = await checkAvailabilityAction({ workspaceId, ...slot });
        return result.ok ? result.data : {};
      }}
      busy={busy}
      submitLabel={t("create")}
      onSubmit={submit}
      cancelHref={source ? `/w/${ws}/meetings/${source.id}` : `/w/${ws}/meetings`}
      warnUnsaved
    />
  );
}
