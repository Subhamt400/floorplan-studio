"use client";

import { PlotSetupWizard } from "@/components/wizard/PlotSetupWizard";
import { StudioShell } from "@/components/studio/StudioShell";
import { useFloorplanStore } from "@/store/useFloorplanStore";

export function AppHome() {
  const wizardCompleted = useFloorplanStore((state) => state.wizardCompleted);
  return wizardCompleted ? <StudioShell /> : <PlotSetupWizard />;
}
