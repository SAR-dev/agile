import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const caddyfile = readFileSync(path.join(root, "docker", "Caddyfile"), "utf8");
const compose = readFileSync(path.join(root, "docker", "docker-compose.yml"), "utf8");

/** The `diagrams.<DOMAIN>` site block, from its address to the next top-level site. */
function diagramsSite(): string {
  const start = caddyfile.indexOf("diagrams.{$DOMAIN:localhost} {");
  if (start < 0) return "";
  const end = caddyfile.indexOf("\n}\n", start);
  return caddyfile.slice(start, end < 0 ? undefined : end + 3);
}

describe("deployment diagrams route", () => {
  it("proxies the diagrams subdomain to the sidecar over the Compose network", () => {
    const site = diagramsSite();
    expect(site).toContain("diagrams.{$DOMAIN:localhost} {");
    expect(site).toContain("reverse_proxy diagrams:8080");
    // HTTPS terminates at Caddy; DIAGRAMS_URL must be https in production.
    expect(site).not.toContain("http://");
  });

  it("allows only the app origin to frame draw.io", () => {
    const site = diagramsSite();
    expect(site).toContain('Content-Security-Policy "frame-ancestors https://{$DOMAIN:localhost}"');
    // The app site's DENY header would break the editor iframe if copied here.
    expect(site).not.toContain("X-Frame-Options");
    expect(site).not.toContain("frame-ancestors 'none'");
  });

  it("defines the sidecar on the diagrams profile with an internal port", () => {
    expect(compose).toMatch(/  diagrams:\n[\s\S]*?profiles: \["diagrams"\]/);
    expect(compose).toMatch(/  diagrams:\n[\s\S]*?expose:\n\s*- "8080"/);
    expect(compose).toContain("jgraph/drawio@sha256:");
  });
});
