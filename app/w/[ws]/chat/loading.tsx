import { getTranslations } from "next-intl/server";
import { ChatSkeleton } from "@/components/system/chat-skeleton";

/** Full-height exception: the chat keeps its column-shaped skeleton. */
export default async function ChatLoading() {
  const t = await getTranslations("projectChat");
  return <ChatSkeleton label={t("loading")} />;
}
