"use client";

import { Info } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { AiSettingsSwitchRows, type AiToggle } from "@/components/settings/ai-settings-switch-rows";
import { BudgetMeter } from "@/components/settings/budget-meter";
import { IndexingStatus } from "@/components/settings/indexing-status";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Switch } from "@/components/ui/switch";

/** Owner-only AI controls. Every change is local to the prototype and confirmed with a toast. */
export function AiSettingsClient({
  enabled,
  embeddings,
  features,
  indexed,
  totalItems,
  tokensUsed,
  budget,
  provider,
  model,
}: {
  enabled: boolean;
  embeddings: boolean;
  features: readonly AiToggle[];
  indexed: number;
  totalItems: number;
  tokensUsed: number;
  budget: number;
  provider: string;
  model: string;
}) {
  const [aiOn, setAiOn] = React.useState(enabled);
  const [embedOn, setEmbedOn] = React.useState(embeddings);

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-4">
          <span className="flex flex-col gap-0.5">
            <Label htmlFor="ai-master" className="text-sm">
              AI features
            </Label>
            <span className="text-xs text-muted-foreground">
              Master switch for this workspace. New workspaces start with AI off; this demo shows the current value.
            </span>
          </span>
          <Switch
            id="ai-master"
            checked={aiOn}
            onCheckedChange={(value) => {
              setAiOn(value === true);
              toast.success(value ? "AI features enabled (demo)" : "AI features disabled (demo)");
            }}
          />
        </div>
      </section>

      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Data sharing: when AI is on, issue titles, descriptions and comments, wiki text you ask about, and search queries are sent to the
          configured provider. Attachments, credentials and API keys are never sent or displayed here.
        </span>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Features</h2>
        <AiSettingsSwitchRows
          settings={features}
          onChange={(id, value) => toast.success(`${id} ${value ? "enabled" : "disabled"} (demo)`)}
        />
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-4">
          <span className="flex flex-col gap-0.5">
            <Label htmlFor="ai-embeddings" className="text-sm">
              Embeddings
            </Label>
            <span className="text-xs text-muted-foreground">Index issue and wiki text so Ask and search can find related content.</span>
          </span>
          <Switch
            id="ai-embeddings"
            checked={embedOn}
            onCheckedChange={(value) => {
              setEmbedOn(value === true);
              toast.success(value ? "Embeddings enabled (demo)" : "Embeddings disabled (demo)");
            }}
          />
        </div>
      </section>

      <IndexingStatus documents={indexed} chunks={totalItems} onReindex={() => toast.success("Reindex started (demo)")} />

      <BudgetMeter used={tokensUsed} limit={budget} label="Monthly token budget" period="Resets in 12 days" />

      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-2 text-base font-semibold">Provider and model</h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span className="flex items-center gap-2">
            <span className="text-muted-foreground">Provider</span>
            <Lozenge tone={provider === "Configured" ? "done" : "danger"}>{provider}</Lozenge>
          </span>
          <span className="flex items-center gap-2">
            <span className="text-muted-foreground">Model</span>
            <Lozenge tone={model === "Configured" ? "done" : "danger"}>{model}</Lozenge>
          </span>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Keys are managed by the server admin and are never shown here.</p>
      </section>
    </div>
  );
}
