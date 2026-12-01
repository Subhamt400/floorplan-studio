"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useFloorplanStore } from "@/store/useFloorplanStore";

let leaveStudio: (() => void) | null = null;

/** Edit Plot and the browser Back button share this check. */
export function requestStudioLeave(): void {
  leaveStudio?.();
}

export function StudioLeaveGuard() {
  const router = useRouter();
  const isDirty = useFloorplanStore((state) => state.isDirty);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    leaveStudio = () => {
      if (useFloorplanStore.getState().isDirty) {
        setOpen(true);
        return;
      }
      router.replace("/setup");
    };
    return () => {
      leaveStudio = null;
    };
  }, [router]);

  useEffect(() => {
    if (!isDirty) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    const current = window.history.state;
    if (!current?.wbFloorplanGuard) {
      window.history.pushState({ ...current, wbFloorplanGuard: true }, "");
    }
    function onPopState() {
      if (useFloorplanStore.getState().isDirty) {
        window.history.pushState({ ...window.history.state, wbFloorplanGuard: true }, "");
        setOpen(true);
        return;
      }
      router.replace("/setup");
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [router]);

  function goToSetup(saveFirst: boolean) {
    if (saveFirst && !useFloorplanStore.getState().saveProject()) return;
    setOpen(false);
    router.replace("/setup");
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unsaved-changes-title"
        className="w-full max-w-md rounded-xl bg-background p-5 text-foreground shadow-xl ring-1 ring-foreground/10"
      >
        <h2 id="unsaved-changes-title" className="text-lg font-semibold tracking-tight">
          Unsaved changes
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">This drawing has edits that are not saved yet.</p>
        <div className="mt-5 flex flex-col gap-2">
          <Button type="button" onClick={() => goToSetup(true)}>
            Save &amp; Go to Plot Setup
          </Button>
          <Button type="button" variant="outline" onClick={() => goToSetup(false)}>
            Discard &amp; Go to Plot Setup
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Keep Editing
          </Button>
        </div>
      </div>
    </div>
  );
}
