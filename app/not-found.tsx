import { SiteNavbar } from "@/components/shell/site-navbar";
import { NotFoundPage } from "@/components/system/not-found-page";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteNavbar />
      <main className="flex flex-1 items-center justify-center p-5">
        <NotFoundPage className="w-full max-w-lg" />
      </main>
    </div>
  );
}
