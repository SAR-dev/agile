import { getTranslations } from "next-intl/server";
import { NotesSkeleton } from "@/components/system/notes-skeleton";

/** Full-height exception: Notes keeps its column-shaped skeleton. */
export default async function NotesLoading() {
  const t = await getTranslations("common");
  return <NotesSkeleton label={t("loading")} />;
}
