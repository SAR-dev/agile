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
