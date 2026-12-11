import { SiteNavbar } from "@/components/shell/site-navbar";
import { MaintenancePage } from "@/components/system/maintenance-page";

export default function Maintenance() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteNavbar />
      <main className="flex flex-1 items-center justify-center p-5">
        <MaintenancePage className="w-full max-w-lg" />
      </main>
    </div>
  );
}
