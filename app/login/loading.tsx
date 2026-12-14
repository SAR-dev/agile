import { AuthCardSkeleton, PublicLoading } from "@/components/system/public-loading";

/** Login segment fallback while the auth page streams. The brand navbar stays on screen. */
export default function LoginLoading() {
  return (
    <PublicLoading centered>
      <AuthCardSkeleton />
    </PublicLoading>
  );
}
