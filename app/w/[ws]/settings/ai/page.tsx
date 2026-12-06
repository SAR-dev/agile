import { Info } from "lucide-react";
import { notFound } from "next/navigation";
import type { AiToggle } from "@/components/settings/ai-settings-switch-rows";
import { BudgetMeter } from "@/components/settings/budget-meter";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { Lozenge } from "@/components/ui/lozenge";
import { mockApi } from "@/lib/mock/api";
import { AiSettingsClient } from "./ai-client";

const FEATURE_DESCRIPTIONS: Record<string, string> = {
  "Smart create": "Suggest fields from pasted notes when creating an issue.",
  "Writing help": "Improve issue and page text while you write.",
  Summaries: "Shorten long issues and wiki pages.",
  Duplicates: "Warn about issues that look the same.",
  Breakdown: "Suggest child issues for epics and stories.",
  "Natural-language filters": "Turn plain language into issue filters.",
  Ask: "Answer questions from workspace content with citations.",
  "Sprint planning": "Suggest scope and capacity when starting a sprint.",
  "Sprint report": "Write the sprint summary from completed work.",
  "Meeting actions": "Extract action items from meeting notes.",
  "Page helpers": "Draft, outline and tidy wiki pages.",
};

export const instant = false;

export default async function AiSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const settings = await mockApi.aiSettings(workspace.id);
  const tokensUsed = await mockApi.tokensUsed(workspace.id);
  const toggles: readonly AiToggle[] = Object.entries(settings.features).map(([name, value]) => ({
    id: name,
    label: name,
    description: FEATURE_DESCRIPTIONS[name] ?? "AI assistance for this part of the workspace.",
    defaultEnabled: value,
  }));

  const base = `/w/${workspace.slug}`;
  const sidebarItems = [
    { id: "general", label: "General", href: `${base}/settings` },
    { id: "members", label: "Members", href: `${base}/settings/members` },
    { id: "invites", label: "Invites", href: `${base}/settings/invites` },
    { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
    { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
    { id: "storage", label: "Storage", href: `${base}/settings/storage` },
  ].map((item) => ({ ...item, active: item.id === "ai" }));

  const isOwner = workspace.role === "owner";

  return (
    <AppFrame workspace={workspace} section="settings" breadcrumb={["Settings", "AI settings"]} sidebarItems={sidebarItems}>
      <div className="mx-auto flex max-w-4xl flex-col gap-5 p-5">
        <PageHeader
          title="AI settings"
          meta={
            <span className="flex items-center gap-2">
              Workspace-wide <Lozenge tone={settings.enabled ? "done" : "neutral"}>{settings.enabled ? "On" : "Off"}</Lozenge>
            </span>
          }
        />
        {!isOwner ? <ReadOnlyBanner /> : null}

        {isOwner ? (
          <AiSettingsClient
            enabled={settings.enabled}
            embeddings={settings.embeddings}
            features={toggles}
            indexed={settings.indexed}
            totalItems={settings.totalItems}
            tokensUsed={tokensUsed}
            budget={settings.budget}
            provider={settings.provider}
            model={settings.model}
          />
        ) : (
          <div className="flex flex-col gap-4">
            <section className="rounded-lg border border-border bg-card p-4">
              <h2 className="mb-2 text-base font-semibold">Current state</h2>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground">AI features</span>
                  <Lozenge tone={settings.enabled ? "done" : "neutral"}>{settings.enabled ? "On" : "Off"}</Lozenge>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground">Embeddings</span>
                  <Lozenge tone={settings.embeddings ? "done" : "neutral"}>{settings.embeddings ? "On" : "Off"}</Lozenge>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground">Provider</span>
                  <Lozenge tone="done">{settings.provider}</Lozenge>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground">Model</span>
                  <Lozenge tone="done">{settings.model}</Lozenge>
                </span>
              </div>
            </section>
            <section>
              <h2 className="mb-2 text-lg font-semibold">Features</h2>
              <div className="rounded-lg border border-border bg-card px-4 py-1">
                {toggles.map((toggle) => (
                  <div key={toggle.id} className="flex items-center justify-between gap-4 border-b border-border/70 py-2 last:border-0">
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm">{toggle.label}</span>
                      <span className="text-xs text-muted-foreground">{toggle.description}</span>
                    </span>
                    <Lozenge tone={toggle.defaultEnabled ? "done" : "neutral"}>{toggle.defaultEnabled ? "On" : "Off"}</Lozenge>
                  </div>
                ))}
              </div>
            </section>
            <section className="rounded-lg border border-border bg-card p-4 text-sm">
              <h2 className="mb-1 text-base font-semibold">Indexing</h2>
              <p className="text-muted-foreground">
                {settings.indexed.toLocaleString()} of {settings.totalItems.toLocaleString()} items indexed. Reindexing is available to
                owners only.
              </p>
            </section>
            <BudgetMeter used={tokensUsed} limit={settings.budget} label="Monthly token budget" period="Resets in 12 days" />
          </div>
        )}

        {!isOwner ? (
          <p className="text-xs text-muted-foreground">
            AI features are off by default in new workspaces; the values above are the current ones.
          </p>
        ) : null}
      </div>
    </AppFrame>
  );
}

function ReadOnlyBanner() {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-muted-foreground" role="status">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>Only owners can change workspace settings. You can read everything here, but nothing can be saved.</span>
    </div>
  );
}
