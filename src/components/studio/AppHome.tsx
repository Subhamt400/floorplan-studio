"use client";

import { PlotSetupWizard } from "@/components/wizard/PlotSetupWizard";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";
import { useFloorplanStore } from "@/store/useFloorplanStore";

export function AppHome() {
  const wizardCompleted = useFloorplanStore((state) => state.wizardCompleted);
  return wizardCompleted ? <StudioWorkspace /> : <PlotSetupWizard />;
}
