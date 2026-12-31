import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  // The /docs pages read docs/*.md at request time; the standalone output only carries traced files.
  outputFileTracingIncludes: {
    "/docs/screenshots/\\[name\\]": ["./docs/screenshots/*.png"],
    "/docs": ["./docs/**/*.md"],
    "/docs/\\[slug\\]": ["./docs/**/*.md"],
    // The AI chat answers app questions from these (lib/ai/app-docs.ts).
    "/api/projects/chat": ["./docs/user-guide.md", "./docs/ja/user-guide.md", "./docs/behavior-reference.md"],
    // Imported by name inside a worker (lib/ai/chat-pdf.ts), which tracing cannot see.
    "/w/**": ["./node_modules/unpdf/**/*"],
  },
  async rewrites() {
    return [
      // The print view is a bare document: serve it outside the workspace shell while keeping its URL.
      { source: "/w/:ws/wiki/:space/:pageId/print", destination: "/print/:ws/:space/:pageId" },
    ];
  },
  async redirects() {
    // Meetings moved from projects to the workspace; old bookmarks and emailed links keep working.
    return [
      { source: "/w/:ws/p/:key/meetings", destination: "/w/:ws/meetings?project=:key", permanent: false },
      { source: "/w/:ws/p/:key/meetings/new", destination: "/w/:ws/meetings/new?project=:key", permanent: false },
      { source: "/w/:ws/p/:key/meetings/:meetingId/edit", destination: "/w/:ws/meetings/:meetingId/edit", permanent: false },
      { source: "/w/:ws/p/:key/meetings/:meetingId", destination: "/w/:ws/meetings/:meetingId", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        // Locale and session affect RSC payloads; a shared `s-maxage` cache
        // would serve the previous language after a language switch.
        source: "/(.*)",
        has: [{ type: "header", key: "RSC" }],
        headers: [{ key: "Cache-Control", value: "private, no-cache, no-store, must-revalidate" }],
      },
      {
        // The worker script must always be revalidated so updates roll out.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
