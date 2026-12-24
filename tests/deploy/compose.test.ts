import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const compose = readFileSync(path.join(process.cwd(), "docker", "docker-compose.yml"), "utf8");

describe("deployment diagrams sidecar", () => {
  it("defines the sidecar on the diagrams profile with an internal port", () => {
    expect(compose).toMatch(/ {2}diagrams:\n[\s\S]*?profiles: \["diagrams"\]/);
    expect(compose).toMatch(/ {2}diagrams:\n[\s\S]*?expose:\n\s*- "8080"/);
    expect(compose).toContain("jgraph/drawio@sha256:");
  });
});
