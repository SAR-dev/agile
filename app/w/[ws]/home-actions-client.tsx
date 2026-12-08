"use client";

import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Header actions for the Home page. Feedback only in the prototype; nothing is persisted. */
export function HomeActions() {
  return (
    <>
      <Button onClick={() => toast.success("Quick create", { description: "The create dialog would open here." })}>
        <Plus className="size-4" aria-hidden="true" />
        Quick create
      </Button>
    </>
  );
}
