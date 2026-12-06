import { MaintenancePage } from "@/components/system/maintenance-page";

export default function Maintenance() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-5">
      <MaintenancePage className="w-full max-w-lg" />
    </main>
  );
}
