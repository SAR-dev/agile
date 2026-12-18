import { redirect } from "next/navigation";

type Props = { params: Promise<{ ws: string }> };

export const instant = false;

/** The dashboard was folded into Home (Phase 3); keep the URL working for bookmarks. */
export default async function DashboardPage({ params }: Props) {
  const { ws } = await params;
  redirect(`/w/${ws}`);
}
