import Link from "next/link";
import { NoAccessPage } from "@/components/system/no-access-page";
import { Button } from "@/components/ui/button";

export default function NoAccess() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-5">
      <NoAccessPage
        title="No workspace access"
        description="You're not a member of any workspace. Ask an owner for an invite."
        className="w-full max-w-lg"
      />
      <Button variant="link" asChild>
        <Link href="/login">Sign out</Link>
      </Button>
    </main>
  );
}
