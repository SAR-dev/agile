import { Monitor, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type SessionInfo = {
  id: string;
  /** Browser and OS, e.g. "Firefox on macOS". */
  device: string;
  kind?: "desktop" | "mobile";
  ip: string;
  /** Already formatted for display (the page converts to the user's timezone), e.g. "2 minutes ago". */
  lastActive: string;
  /** When the session was created, already formatted. Tells otherwise identical rows apart. */
  signedIn?: string;
  /** The session making this request. It has no Revoke button (use sign out). */
  current?: boolean;
};

function SessionRow({ session, onRevoke, pending }: { session: SessionInfo; onRevoke?: (id: string) => void; pending?: boolean }) {
  const t = useTranslations("account");
  const Icon = session.kind === "mobile" ? Smartphone : Monitor;
  return (
    <TableRow>
      <TableCell>
        <span className="flex items-center gap-2 py-1">
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="flex flex-col">
            <span className="block max-w-64 truncate font-medium" title={session.device}>
              {session.device}
            </span>
            {session.signedIn ? (
              <span className="block text-xs text-muted-foreground">{t("signedInAt", { time: session.signedIn })}</span>
            ) : null}
            {/* On phones the Last active column is hidden, so the time moves under the device name. */}
            <span className="text-xs text-muted-foreground sm:hidden">{t("activeAt", { time: session.lastActive })}</span>
          </span>
          {session.current ? <Lozenge>{t("thisDevice")}</Lozenge> : null}
        </span>
      </TableCell>
      <TableCell className="hidden font-mono text-xs text-muted-foreground sm:table-cell">{session.ip}</TableCell>
      <TableCell className="hidden text-muted-foreground sm:table-cell">{session.lastActive}</TableCell>
      <TableCell className="text-right">
        {session.current ? null : (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pending}
                aria-busy={pending || undefined}
                aria-label={t("revokeSessionOn", { device: session.device })}
              >
                {t("revoke")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("revokeSessionTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("revokeSessionBody")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                <AlertDialogAction disabled={pending} onClick={() => onRevoke?.(session.id)}>
                  {t("revoke")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </TableCell>
    </TableRow>
  );
}

/** Active sessions for Account > Security. `pendingId` disables the row whose revoke is in flight. */
function SessionsTable({
  sessions,
  onRevoke,
  pendingId,
  scroll,
}: {
  sessions: readonly SessionInfo[];
  onRevoke?: (id: string) => void;
  pendingId?: string | null;
  /** Bound the table height and keep the header in view. Use it when the list is paged or can be long. */
  scroll?: boolean;
}) {
  const t = useTranslations("account");
  return (
    <Table containerClassName={scroll ? "max-h-[640px] overflow-y-auto" : undefined}>
      <TableHeader sticky={scroll}>
        <TableRow className="hover:bg-transparent">
          <TableHead>{t("columnDevice")}</TableHead>
          <TableHead className="hidden sm:table-cell">{t("columnIp")}</TableHead>
          <TableHead className="hidden sm:table-cell">{t("columnLastActive")}</TableHead>
          <TableHead>
            <span className="sr-only">{t("actions")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sessions.map((s) => (
          <SessionRow key={s.id} session={s} onRevoke={onRevoke} pending={pendingId === s.id} />
        ))}
      </TableBody>
    </Table>
  );
}

export type { SessionInfo };
export { SessionRow, SessionsTable };
