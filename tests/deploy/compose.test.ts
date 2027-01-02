import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const compose = readFileSync(path.join(process.cwd(), "docker", "docker-compose.yml"), "utf8");

function serviceBlock(name: string): string {
  const lines = compose.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  if (start < 0) throw new Error(`Missing ${name} service`);
  const end = lines.findIndex((line, i) => i > start && /^ {2}[\w-]+:$/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

describe("deployment diagrams sidecar", () => {
  it("defines the sidecar on the diagrams profile with an internal port", () => {
    expect(compose).toMatch(/ {2}diagrams:\n[\s\S]*?profiles: \["diagrams"\]/);
    expect(compose).toMatch(/ {2}diagrams:\n[\s\S]*?expose:\n\s*- "8080"/);
    expect(compose).toContain("jgraph/drawio@sha256:");
  });
});

describe("container hardening", () => {
  it.each(["app", "worker"])("drops capabilities and mounts a read-only root with writable /tmp for %s", (name) => {
    const block = serviceBlock(name);
    expect(block).toContain('security_opt: ["no-new-privileges:true"]');
    expect(block).toContain('cap_drop: ["ALL"]');
    expect(block).toContain("read_only: true");
    expect(block).toContain('tmpfs: ["/tmp"]');
  });

  it("starts the ClamAV scanner without a profile", () => {
    expect(serviceBlock("clamav")).not.toMatch(/^\s*profiles:/m);
  });
});

describe("error tracker overlay", () => {
  const overlay = readFileSync(path.join(process.cwd(), "docker", "docker-compose.errors.yml"), "utf8");

  it("keeps Bugsink out of the base stack, pinned and on loopback", () => {
    expect(compose).not.toContain("bugsink");
    expect(overlay).toMatch(/image: bugsink\/bugsink:[\d.]+@sha256:[0-9a-f]{64}\n/);
    expect(overlay).toMatch(/"127\.0\.0\.1:\$\{BUGSINK_PORT:-8000\}:8000"/);
  });
});

describe("blue/green overlay", () => {
  const overlay = readFileSync(path.join(process.cwd(), "docker", "docker-compose.bluegreen.yml"), "utf8");
  const script = readFileSync(path.join(process.cwd(), "scripts", "deploy-blue-green.sh"), "utf8");

  it("removes the direct app port, adds a green slot and a proxy on the app port", () => {
    expect(overlay).toContain("ports: !reset []");
    expect(overlay).toMatch(/ {2}app-green:\n/);
    expect(overlay).toMatch(/ {2}proxy:\n[\s\S]*?"127\.0\.0\.1:\$\{APP_PORT:-4000\}:80"/);
  });

  it("preserves X-Forwarded-For through the proxy and uses bash safely", () => {
    expect(script).toContain("map \\$http_x_forwarded_for \\$agile_forwarded_for");
    expect(script).toContain("nginx -s reload");
    expect(script.startsWith("#!/usr/bin/env bash")).toBe(true);
    expect(script).toContain("set -euo pipefail");
  });
});
