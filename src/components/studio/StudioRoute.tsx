"use client";

import { useLayoutEffect, useState } from "react";
import { StudioLeaveGuard } from "@/components/studio/StudioLeaveGuard";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";
import { hydrateActiveProject } from "@/store/useFloorplanStore";

export function StudioRoute() {
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    hydrateActiveProject();
    setReady(true);
  }, []);

  if (!ready) return <div className="h-dvh bg-background" />;

  return (
    <>
      <StudioLeaveGuard />
      <StudioWorkspace />
    </>
  );
}
