import { UserAvatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

interface GroupUser {
  id: string;
  name: string;
  src?: string | null;
}

function AvatarGroup({ users, max = 4, className }: { users: GroupUser[]; max?: number; className?: string }) {
  const shown = users.slice(0, max);
  const extra = users.length - shown.length;
  return (
    <div data-slot="avatar-group" className={cn("flex items-center -space-x-0.5", className)}>
      {shown.map((user) => (
        <UserAvatar key={user.id} id={user.id} name={user.name} src={user.src} className="ring-2 ring-background" />
      ))}
      {extra > 0 ? (
        <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-2 ring-background">
          +{extra}
        </span>
      ) : null}
    </div>
  );
}

export { AvatarGroup };
