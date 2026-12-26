import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile } from "@/components/ui/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DORMANT_DAYS,
  getActivitySummary,
  getContentActivity,
  getStaleApiTokens,
  getStorageActivity,
  getWikiActivity,
  listRecentSessions,
  STALE_TOKEN_DAYS,
} from "@/lib/admin/activity";
import { formatBytes } from "@/lib/format/bytes";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "../_guard";

/**
 * Installation-wide usage aggregates for system admins: active/dormant
 * accounts, recent sessions, wiki popularity, content growth, storage by
 * workspace, and stale API tokens. Aggregate-only — no per-user history.
 */
export const instant = false;

export default async function AdminActivityPage() {
  const ctx = await requireAdminPage();
  const [t, nav, locale] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getLocale()]);
  const [summary, recentSessions, wiki, content, storage, staleTokens] = await Promise.all([
    getActivitySummary(ctx),
    listRecentSessions(ctx),
    getWikiActivity(ctx),
    getContentActivity(ctx),
    getStorageActivity(ctx),
    getStaleApiTokens(ctx),
  ]);
  const fmt = (value: Date | null) => (value ? formatDateTime(value.toISOString(), locale) : null);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("activity")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("activity")} meta={t("activityHint")} />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label={t("activeUsers30d")}
            value={summary.activeUsers30d}
            hint={t("activeUsersHint", { d1: summary.activeUsers1d, d7: summary.activeUsers7d })}
          />
          <StatTile label={t("signIns30d")} value={summary.signIns30d} />
          <StatTile label={t("neverViewed")} value={wiki.neverViewedCount} />
          <StatTile label={t("staleTokensTitle")} value={staleTokens.count} />
        </div>

        <section aria-labelledby="dormant-heading" className="flex flex-col gap-2">
          <h2 id="dormant-heading" className="text-lg font-semibold">
            {t("dormantTitle")} ({summary.dormantCount})
          </h2>
          <p className="text-sm text-muted-foreground">{t("dormantHint", { days: DORMANT_DAYS })}</p>
          {summary.dormantUsers.length === 0 ? (
            <EmptyState title={t("noDormant")} />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-3">{t("user")}</TableHead>
                    <TableHead className="pr-3 text-right">{t("lastSignIn")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.dormantUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="pl-3">
                        <div>{user.name}</div>
                        <div className="text-xs text-muted-foreground">{user.email}</div>
                      </TableCell>
                      <TableCell className="pr-3 text-right text-xs text-muted-foreground">
                        {fmt(user.lastLoginAt) ?? t("neverSignedIn")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        <section aria-labelledby="sessions-heading" className="flex flex-col gap-2">
          <h2 id="sessions-heading" className="text-lg font-semibold">
            {t("recentSessions")}
          </h2>
          {recentSessions.length === 0 ? (
            <EmptyState title={t("noSessions")} />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-3">{t("user")}</TableHead>
                    <TableHead className="max-md:hidden">{t("signedIn")}</TableHead>
                    <TableHead>{t("lastSeen")}</TableHead>
                    <TableHead className="max-lg:hidden">{t("device")}</TableHead>
                    <TableHead className="pr-3 text-right max-md:hidden">{t("ipAddress")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentSessions.map((session) => (
                    <TableRow key={session.id}>
                      <TableCell className="pl-3">
                        <div>{session.userName}</div>
                        <div className="text-xs text-muted-foreground">{session.userEmail}</div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-md:hidden">{fmt(session.createdAt)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{fmt(session.lastSeenAt)}</TableCell>
                      <TableCell className="max-w-48 truncate text-xs text-muted-foreground max-lg:hidden">
                        {session.userAgent ?? "—"}
                      </TableCell>
                      <TableCell className="pr-3 text-right font-mono text-xs text-muted-foreground max-md:hidden">
                        {session.ip ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        <section aria-labelledby="wiki-heading" className="flex flex-col gap-4">
          <h2 id="wiki-heading" className="text-lg font-semibold">
            {t("wikiPopularity")}
          </h2>
          <div className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">{t("topPages30d")}</h3>
            {wiki.topPages.length === 0 ? (
              <EmptyState title={t("noWikiViews")} />
            ) : (
              <div className="rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-3">{t("page")}</TableHead>
                      <TableHead className="max-md:hidden">{t("space")}</TableHead>
                      <TableHead className="max-lg:hidden">{t("workspace")}</TableHead>
                      <TableHead className="pr-3 text-right">{t("views")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {wiki.topPages.map((page) => (
                      <TableRow key={`${page.spaceKey}:${page.title}`}>
                        <TableCell className="max-w-64 truncate pl-3">{page.title}</TableCell>
                        <TableCell className="text-muted-foreground max-md:hidden">
                          {page.spaceKey} · {page.spaceName}
                        </TableCell>
                        <TableCell className="text-muted-foreground max-lg:hidden">{page.workspaceName}</TableCell>
                        <TableCell className="pr-3 text-right tabular-nums">{page.views}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">{t("topSpaces30d")}</h3>
            {wiki.topSpaces.length === 0 ? (
              <EmptyState title={t("noWikiViews")} />
            ) : (
              <div className="rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-3">{t("space")}</TableHead>
                      <TableHead className="max-md:hidden">{t("workspace")}</TableHead>
                      <TableHead className="pr-3 text-right">{t("views")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {wiki.topSpaces.map((space) => (
                      <TableRow key={`${space.spaceKey}:${space.spaceName}`}>
                        <TableCell className="pl-3">
                          {space.spaceKey} · {space.spaceName}
                        </TableCell>
                        <TableCell className="text-muted-foreground max-md:hidden">{space.workspaceName}</TableCell>
                        <TableCell className="pr-3 text-right tabular-nums">{space.views}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">{t("neverViewedTitle")}</h3>
            {wiki.neverViewedPages.length === 0 ? (
              <EmptyState title={t("noNeverViewed")} />
            ) : (
              <div className="rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-3">{t("page")}</TableHead>
                      <TableHead className="max-md:hidden">{t("space")}</TableHead>
                      <TableHead className="max-lg:hidden">{t("workspace")}</TableHead>
                      <TableHead className="pr-3 text-right">{t("updated")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {wiki.neverViewedPages.map((page) => (
                      <TableRow key={`${page.spaceKey}:${page.title}`}>
                        <TableCell className="max-w-64 truncate pl-3">{page.title}</TableCell>
                        <TableCell className="text-muted-foreground max-md:hidden">{page.spaceKey}</TableCell>
                        <TableCell className="text-muted-foreground max-lg:hidden">{page.workspaceName}</TableCell>
                        <TableCell className="pr-3 text-right text-xs text-muted-foreground">{fmt(page.updatedAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="content-heading" className="flex flex-col gap-4">
          <h2 id="content-heading" className="text-lg font-semibold">
            {t("contentActivity")}
          </h2>
          <div className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">{t("createdPerWeek")}</h3>
            {content.weeks.length === 0 ? (
              <EmptyState title={t("noContentWeeks")} />
            ) : (
              <div className="rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-3">{t("week")}</TableHead>
                      <TableHead className="text-right">{nav("tickets")}</TableHead>
                      <TableHead className="pr-3 text-right">{t("comments")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {content.weeks.map((row) => (
                      <TableRow key={row.week}>
                        <TableCell className="pl-3 font-mono text-xs">{row.week}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.tickets}</TableCell>
                        <TableCell className="pr-3 text-right tabular-nums">{row.comments}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">{t("workspacesByTickets")}</h3>
            {content.workspaceRanking.length === 0 ? (
              <EmptyState title={t("noWorkspacesAdmin")} />
            ) : (
              <div className="rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-3">{t("workspace")}</TableHead>
                      <TableHead className="text-right">{t("tickets")}</TableHead>
                      <TableHead className="pr-3 text-right">{t("members")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {content.workspaceRanking.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="pl-3">
                          {row.name}
                          {row.archived ? <span className="text-xs text-muted-foreground"> · {t("archived")}</span> : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{row.tickets}</TableCell>
                        <TableCell className="pr-3 text-right tabular-nums">{row.members}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="storage-heading" className="flex flex-col gap-4">
          <h2 id="storage-heading" className="text-lg font-semibold">
            {t("storageByWorkspace")}
          </h2>
          {storage.byWorkspace.length === 0 ? (
            <EmptyState title={t("noStorage")} />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-3">{t("workspace")}</TableHead>
                    <TableHead className="pr-3 text-right">{nav("storage")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {storage.byWorkspace.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="pl-3">{row.name}</TableCell>
                      <TableCell className="pr-3 text-right tabular-nums">
                        {row.quotaBytes
                          ? t("storageOf", { used: formatBytes(row.usedBytes), quota: formatBytes(row.quotaBytes) })
                          : `${formatBytes(row.usedBytes)}${t("noLimit")}`}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">{t("largestAttachments")}</h3>
            {storage.largest.length === 0 ? (
              <EmptyState title={t("noStorage")} />
            ) : (
              <div className="rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-3">{t("file")}</TableHead>
                      <TableHead className="max-md:hidden">{t("workspace")}</TableHead>
                      <TableHead>{t("size")}</TableHead>
                      <TableHead className="pr-3 text-right max-lg:hidden">{t("when")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {storage.largest.map((file) => (
                      <TableRow key={file.id}>
                        <TableCell className="max-w-64 truncate pl-3">{file.filename}</TableCell>
                        <TableCell className="text-muted-foreground max-md:hidden">{file.workspaceName}</TableCell>
                        <TableCell className="tabular-nums">{formatBytes(file.sizeBytes)}</TableCell>
                        <TableCell className="pr-3 text-right text-xs text-muted-foreground max-lg:hidden">{fmt(file.createdAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="tokens-heading" className="flex flex-col gap-2">
          <h2 id="tokens-heading" className="text-lg font-semibold">
            {t("staleTokensTitle")} ({staleTokens.count})
          </h2>
          <p className="text-sm text-muted-foreground">{t("staleTokensHint", { days: STALE_TOKEN_DAYS })}</p>
          {staleTokens.tokens.length === 0 ? (
            <EmptyState title={t("noStaleTokens")} />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-3">{t("token")}</TableHead>
                    <TableHead className="max-lg:hidden">{t("workspace")}</TableHead>
                    <TableHead className="max-md:hidden">{t("createdBy")}</TableHead>
                    <TableHead className="pr-3 text-right">{t("lastUsed")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {staleTokens.tokens.map((token) => (
                    <TableRow key={token.id}>
                      <TableCell className="pl-3">
                        <div>{token.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">{token.tokenPrefix}…</div>
                      </TableCell>
                      <TableCell className="text-muted-foreground max-lg:hidden">{token.workspaceName}</TableCell>
                      <TableCell className="text-muted-foreground max-md:hidden">
                        <div>{token.creatorName}</div>
                        <div className="text-xs">{token.creatorEmail}</div>
                      </TableCell>
                      <TableCell className="pr-3 text-right text-xs text-muted-foreground">
                        {fmt(token.lastUsedAt) ?? t("neverUsed")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
