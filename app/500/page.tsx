import { SiteNavbar } from "@/components/shell/site-navbar";
import { Error500Page } from "@/components/system/error-500-page";

export default function ServerErrorPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteNavbar />
      <main className="flex flex-1 items-center justify-center p-5">
        <Error500Page className="w-full max-w-lg" />
      </main>
    </div>
  );
}
