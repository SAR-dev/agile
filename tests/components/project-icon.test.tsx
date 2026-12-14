// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProjectIcon } from "@/components/projects/project-icon";
import { uploadedIconSrc } from "@/lib/projects/icons";

afterEach(cleanup);

const tile = (iconKey: string | null) => render(<ProjectIcon projectId="p1" projectKey="ENG" iconKey={iconKey} />).container;

describe("ProjectIcon", () => {
  it("draws a preset glyph", () => {
    expect(tile("preset:rocket").querySelector("svg")).not.toBeNull();
  });

  it("falls back to initials from the key", () => {
    expect(tile(null).textContent).toBe("EN");
    cleanup();
    expect(tile("preset:unknown").textContent).toBe("EN");
  });

  it("points uploaded images at the authenticated route", () => {
    expect(uploadedIconSrc("p1", "icons/w/p1/abc.png")).toBe("/api/projects/p1/icon?v=abc.png");
    expect(uploadedIconSrc("p1", "preset:rocket")).toBeNull();
  });
});
