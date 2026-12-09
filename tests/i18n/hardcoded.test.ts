import { describe, expect, it } from "vitest";
import { checkMigratedDirectories, findHardcodedStrings } from "../../scripts/check-i18n";

describe("hardcoded-string check", () => {
  it("flags JSX text and untranslated attributes", () => {
    const source = `
      export function Example() {
        return (
          <div aria-label="Close" title={t("title")}>
            Hello <span>world</span>
            <button placeholder={\`Type here\`}>Save</button>
            <span>ENG-42</span>
            <span>•</span>
          </div>
        );
      }`;
    const found = findHardcodedStrings("example.tsx", source);
    expect(found.map((item) => item.text)).toEqual(["Close", "Hello", "world", "Type here", "Save"]);
  });

  it("has no hardcoded strings in migrated directories", () => {
    expect(checkMigratedDirectories()).toEqual([]);
  });
});
