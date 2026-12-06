"use client";

import { Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Header actions for the Home page. Feedback only in the prototype; nothing is persisted. */
export function HomeActions() {
  return (
    <>
      <Button
        variant="secondary"
        onClick={() =>
          toast.success("Catch me up", {
            description: "3 issues moved, 2 pages updated and 2 mentions since your last visit.",
          })
        }
      >
        <Sparkles className="size-4" aria-hidden="true" />
        Catch me up
      </Button>
      <Button onClick={() => toast.success("Quick create", { description: "The create dialog would open here." })}>
        <Plus className="size-4" aria-hidden="true" />
        Quick create
      </Button>
    </>
  );
}
