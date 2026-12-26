import { NotFoundPage } from "@/components/system/not-found-page";

/** A missing or deleted post keeps the shell. */
export default function FeedbackNotFound() {
  return (
    <div className="flex flex-1 items-center justify-center p-5">
      <NotFoundPage homeHref="/feedback" className="w-full max-w-lg" />
    </div>
  );
}
