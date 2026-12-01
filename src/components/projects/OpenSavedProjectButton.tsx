"use client";

import { useState } from "react";
import { SavedProjectsDialog } from "@/components/projects/SavedProjectsDialog";

export function OpenSavedProjectButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground"
      >
        Open Saved Project
      </button>
      <SavedProjectsDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
