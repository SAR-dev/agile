import { AuthCardSkeleton, PublicLoading } from "@/components/system/public-loading";

/** Invite segment fallback while the invite page streams. The brand navbar stays on screen. */
export default function InviteLoading() {
  return (
    <PublicLoading centered>
      <AuthCardSkeleton />
    </PublicLoading>
  );
}
