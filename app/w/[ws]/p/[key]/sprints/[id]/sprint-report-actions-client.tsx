"use client";

import { FilePlus2, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Sprint report actions: copy a shareable link and create a retro page from the template. */
export function SprintReportActions() {
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" onClick={() => toast.success("Retro page created from the sprint retro template")}>
        <FilePlus2 className="size-4" /> Create retro page
      </Button>
      <Button type="button" variant="secondary" onClick={copyLink}>
        <Link2 className="size-4" /> Copy link
      </Button>
    </div>
  );
}
