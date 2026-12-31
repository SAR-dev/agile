import { getTranslations } from "next-intl/server";
import { ChatFullSkeleton } from "@/components/projects/chat-full-skeleton";

/** Fallback for the full-screen chat page; the rail and top bar stay on screen from the layout. */
export default async function ChatLoading() {
  const t = await getTranslations("projectChat");
  return <ChatFullSkeleton label={t("loading")} />;
}
