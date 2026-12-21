// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CollapsibleSection } from "@/components/disclosure/collapsible-section";
import { PageRelatedIssues } from "@/components/wiki/page-related-issues";
import en from "@/messages/en.json";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/issues", () => ({ searchLinkableIssuesAction: search }));
vi.mock("next/navigation", () => ({ useParams: () => ({ ws: "demo" }), useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const withIntl = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

beforeEach(() => {
  search.mockReset();
  search.mockResolvedValue({ ok: true, data: [] });
});
afterEach(cleanup);

describe("PageRelatedIssues in a folded section", () => {
  it("runs no search until the section is opened", async () => {
    render(
      withIntl(
        <CollapsibleSection title="Related issues">
          {(open) => <PageRelatedIssues workspaceId="w1" issues={[]} canAdd adding={false} searchEnabled={open} onPick={() => undefined} />}
        </CollapsibleSection>,
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(search).not.toHaveBeenCalled();
  });

  it("searches right away when the section starts open because the page already has related issues", async () => {
    render(
      withIntl(
        <CollapsibleSection title="Related issues" hasValues>
          {(open) => <PageRelatedIssues workspaceId="w1" issues={[]} canAdd adding={false} searchEnabled={open} onPick={() => undefined} />}
        </CollapsibleSection>,
      ),
    );
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
  });

  it("never searches for a viewer who cannot add", async () => {
    render(withIntl(<PageRelatedIssues workspaceId="w1" issues={[]} canAdd={false} adding={false} onPick={() => undefined} />));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(search).not.toHaveBeenCalled();
  });
});
