import { NotFoundPage } from "@/components/system/not-found-page";

/** Segment 404: admin not-found pages keep the shell (rail/sidebar/topbar). */
export default function AdminNotFound() {
  return (
    <div className="flex flex-1 items-center justify-center p-5">
      <NotFoundPage homeHref="/admin" className="w-full max-w-lg" />
    </div>
  );
}
