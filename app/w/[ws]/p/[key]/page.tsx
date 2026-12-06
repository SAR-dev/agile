import { redirect } from "next/navigation";

type Props = { params: Promise<{ ws: string; key: string }> };

/** The project root opens the board; there is no separate project home page. */
export const instant = false;

export default async function ProjectRootPage({ params }: Props) {
  const { ws, key } = await params;
  redirect(`/w/${ws}/p/${key}/board`);
}
