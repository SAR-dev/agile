import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Serves the user guide's images from docs/screenshots. The Docker image also copies them into public/,
 * which takes precedence; this covers `pnpm dev`, `pnpm start` and serverless deployments.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-z0-9-]+\.png$/.test(name)) return new Response(null, { status: 404 });
  try {
    const image = await readFile(path.join(process.cwd(), "docs", "screenshots", name));
    return new Response(new Uint8Array(image), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
