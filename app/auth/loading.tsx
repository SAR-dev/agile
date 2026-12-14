import { AuthCardSkeleton, PublicLoading } from "@/components/system/public-loading";

/** Auth segment fallback while the magic-link page streams. The brand navbar stays on screen. */
export default function AuthLoading() {
  return (
    <PublicLoading centered>
      <AuthCardSkeleton />
    </PublicLoading>
  );
}
