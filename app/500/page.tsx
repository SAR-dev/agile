import { Error500Page } from "@/components/system/error-500-page";

export default function ServerErrorPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-5">
      <Error500Page className="w-full max-w-lg" />
    </main>
  );
}
