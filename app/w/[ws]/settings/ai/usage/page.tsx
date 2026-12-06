import { Info } from "lucide-react";
import { notFound } from "next/navigation";
import { AiUsageTable } from "@/components/settings/ai-usage-table";
import { BudgetMeter } from "@/components/settings/budget-meter";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { BarChartCard, CHART_COLORS } from "@/components/ui/chart";
import { StatTile } from "@/components/ui/stat-tile";
import { formatDate, mockApi } from "@/lib/mock/api";

export const instant = false;

export default async function AiUsagePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const usage = await mockApi.aiUsage(workspace.id);
  const settings = await mockApi.aiSettings(workspace.id);
  const tokensUsed = await mockApi.tokensUsed(workspace.id);

  const requests = usage.reduce((sum, day) => sum + day.requests, 0);
  const accepted = usage.reduce((sum, day) => sum + day.accepted, 0);
  const errors = usage.reduce((sum, day) => sum + day.errors, 0);
  const acceptanceRate = requests > 0 ? Math.round((accepted / requests) * 100) : 0;

  const chartData = usage.map((day) => ({ day: formatDate(day.date), tokens: day.tokens }));
  // The mock has no latency column; derive a stable stand-in so the shared table has believable numbers.
  const tableUsage = usage.map((day) => ({
    day: formatDate(day.date),
    requests: day.requests,
    tokens: day.tokens,
    latencyMs: Math.round(day.tokens / Math.max(day.requests, 1)),
  }));

  const base = `/w/${workspace.slug}`;
  const sidebarItems = [
    { id: "general", label: "General", href: `${base}/settings` },
    { id: "members", label: "Members", href: `${base}/settings/members` },
    { id: "invites", label: "Invites", href: `${base}/settings/invites` },
    { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
    { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
    { id: "storage", label: "Storage", href: `${base}/settings/storage` },
  ].map((item) => ({ ...item, active: item.id === "usage" }));

  return (
    <AppFrame workspace={workspace} section="settings" breadcrumb={["Settings", "AI usage"]} sidebarItems={sidebarItems}>
      <div className="mx-auto flex max-w-4xl flex-col gap-5 p-5">
        <PageHeader title="AI usage" meta="This month" />
        {workspace.role === "member" ? <ReadOnlyBanner /> : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Tokens used" value={tokensUsed.toLocaleString()} hint={`of ${settings.budget.toLocaleString()} budgeted`} />
          <StatTile label="Requests" value={requests.toLocaleString()} hint={`${usage.length} days tracked`} />
          <StatTile label="Acceptance" value={`${acceptanceRate}%`} hint={`${accepted} accepted suggestions`} />
          <StatTile label="Errors" value={errors.toLocaleString()} hint="Failed requests this month" />
        </div>

        <BudgetMeter used={tokensUsed} limit={settings.budget} label="Monthly AI budget" period="Resets in 12 days" />

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="mb-1 text-base font-semibold">Tokens by day</h2>
          <p className="mb-3 text-xs text-muted-foreground">Daily token use across all AI features in this workspace.</p>
          <BarChartCard
            data={chartData}
            series={[{ key: "tokens", label: "Tokens", color: CHART_COLORS.primary }]}
            xKey="day"
            height={200}
          />
        </section>

        <AiUsageTable usage={tableUsage} />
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
