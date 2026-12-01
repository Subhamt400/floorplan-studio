"use client";

import { useLayoutEffect, useState } from "react";
import { PlotSetupWizard } from "@/components/wizard/PlotSetupWizard";
import { hydrateActiveProject } from "@/store/useFloorplanStore";

export function SetupRoute() {
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    hydrateActiveProject();
    setReady(true);
  }, []);

  if (!ready) return <div className="min-h-dvh bg-muted/40" />;

  return <PlotSetupWizard />;
}
