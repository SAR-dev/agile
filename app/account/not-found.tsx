import { NotFoundPage } from "@/components/system/not-found-page";

/** Segment 404: account pages keep the shell (rail/topbar from app/account/layout). */
export default function AccountNotFound() {
  return (
    <div className="flex flex-1 items-center justify-center p-5">
      <NotFoundPage homeHref="/account" className="w-full max-w-lg" />
    </div>
  );
}
