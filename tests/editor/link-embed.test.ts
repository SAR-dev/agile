import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { fetchLinkEmbed, parseLinkEmbedHtml } from "@/lib/editor/link-embed";

const PAGE = `<!doctype html><html><head>
<title>Fallback Title</title>
<meta content="OG &amp; Title" property="og:title">
<meta property="og:description" content="A &quot;quoted&quot; description">
<meta property="og:image" content="/cover.png">
</head><body>hi</body></html>`;

describe("parseLinkEmbedHtml", () => {
  it("drops an image URL over the validator's cap", () => {
    const long = `https://example.com/${"a".repeat(2100)}.png`;
    expect(parseLinkEmbedHtml(`<meta property="og:image" content="${long}">`, "https://example.com").image).toBeNull();
  });

  it("reads Open Graph tags regardless of attribute order and decodes entities", () => {
    expect(parseLinkEmbedHtml(PAGE, "https://example.com/post/1")).toEqual({
      url: "https://example.com/post/1",
      title: "OG & Title",
      description: 'A "quoted" description',
      image: "https://example.com/cover.png",
    });
  });

  it("falls back to the title tag, then the hostname", () => {
    const bare = parseLinkEmbedHtml("<html><head><title>Plain</title></head></html>", "https://example.com/x");
    expect(bare.title).toBe("Plain");
    expect(bare.image).toBeNull();
    const empty = parseLinkEmbedHtml("<html></html>", "https://example.com/x");
    expect(empty.title).toBe("example.com");
  });

  it("drops non-http images", () => {
    const html = `<meta property="og:image" content="javascript:alert(1)">`;
    expect(parseLinkEmbedHtml(html, "https://example.com/").image).toBeNull();
  });
});

describe("fetchLinkEmbed", () => {
  let server: Server | null = null;

  async function serve(handler: (url: string) => { status: number; headers?: Record<string, string>; body?: string }): Promise<string> {
    server = createServer((req, res) => {
      const out = handler(req.url ?? "/");
      res.writeHead(out.status, out.headers ?? { "content-type": "text/html" });
      res.end(out.body ?? "");
    });
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  afterEach(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = null;
  });

  it("fetches and parses metadata, following a redirect", async () => {
    const base = await serve((url) => (url === "/old" ? { status: 301, headers: { location: "/page" } } : { status: 200, body: PAGE }));
    const embed = await fetchLinkEmbed(`${base}/old`, { allowPrivateNetwork: true });
    expect(embed.title).toBe("OG & Title");
    expect(embed.url).toBe(`${base}/page`);
    expect(embed.image).toBe(`${base}/cover.png`);
  });

  it("refuses private targets without the deployment flag", async () => {
    const base = await serve(() => ({ status: 200, body: PAGE }));
    await expect(fetchLinkEmbed(`${base}/page`, { allowPrivateNetwork: false })).rejects.toThrow(/could not be fetched/);
  });

  it("refuses metadata addresses, userinfo URLs and non-http schemes", async () => {
    await expect(fetchLinkEmbed("http://169.254.169.254/latest/meta-data", { allowPrivateNetwork: true })).rejects.toThrow(
      /could not be fetched/,
    );
    await expect(fetchLinkEmbed("https://user:pass@example.com/page", { allowPrivateNetwork: true })).rejects.toThrow(
      /could not be fetched/,
    );
    await expect(fetchLinkEmbed("javascript:alert(1)", { allowPrivateNetwork: true })).rejects.toThrow(/could not be fetched/);
  });

  it("re-validates redirect targets", async () => {
    const base = await serve((url) =>
      url === "/jump" ? { status: 302, headers: { location: "http://169.254.169.254/" } } : { status: 200, body: PAGE },
    );
    await expect(fetchLinkEmbed(`${base}/jump`, { allowPrivateNetwork: true })).rejects.toThrow(/could not be fetched/);
  });
});
