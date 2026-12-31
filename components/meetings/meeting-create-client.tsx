"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createMeetingAction } from "@/app/actions/meetings";
import { emptyMeetingFormValues, MeetingForm, type MeetingFormValues, meetingFieldsPayload } from "./meeting-form";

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
  /** The signed-in creator, preselected as an attendee. */
  creatorId: string;
};

/** The new-meeting page body: the shared form, then on to the saved meeting (agenda page auto-created in the chosen space; project tag optional). */
export function MeetingCreateClient({ ws, workspaceId, defaultProjectKey, projects, today, spaces, members, creatorId }: Props) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const initial = React.useMemo(
    () => emptyMeetingFormValues(spaces[0]?.key ?? "", today, defaultProjectKey, creatorId),
    [spaces, today, defaultProjectKey, creatorId],
  );

  const submit = async (values: MeetingFormValues) => {
    if (busy || !values.spaceKey) return;
    setBusy(true);
    try {
      const result = await createMeetingAction({
        workspaceId,
        spaceKey: values.spaceKey,
        ...meetingFieldsPayload(values),
      });
      if (!result.ok) {
        toast.error(result.error.message);
        setBusy(false);
        return;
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
      busy={busy}
      submitLabel={t("create")}
      onSubmit={submit}
      cancelHref={`/w/${ws}/meetings`}
      warnUnsaved
    />
  );
}
