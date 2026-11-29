"use client";

import { Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  floorLabel,
  facingFromEdge,
  formatAreaSqFt,
  formatAreaSqM,
  formatKathaChhatak,
  formatLength,
  measurePlot,
} from "@/components/wizard/draft";
import { convertLength, type LengthUnit } from "@/engine/geometry/units";
import { useFloorplanStore } from "@/store/useFloorplanStore";

const JURISDICTION_LABEL: Record<string, string> = {
  kmc: "KMC",
  hmc: "HMC",
  "wb-municipal-2007": "WB Municipality",
};

const USE_LABEL: Record<string, string> = {
  residential: "Home",
  commercial: "Commercial",
  industrial: "Industrial",
  mixed: "Mixed-use",
  educational: "Educational",
  institutional: "Institutional",
  assembly: "Assembly",
  business: "Business",
  mercantile: "Mercantile",
  storage: "Storage",
  hazardous: "Hazardous",
};

export function StudioShell() {
  const plot = useFloorplanStore((state) => state.plot);
  const buildingUse = useFloorplanStore((state) => state.buildingUse);
  const floors = useFloorplanStore((state) => state.floors);
  const displayUnit = useFloorplanStore((state) => state.displayUnit);
  const measured = measurePlot(plot);
  const lengthUnit: LengthUnit = displayUnit === "ft" ? "ft" : "m";

  function editPlot() {
    useFloorplanStore.setState({ wizardCompleted: false });
  }

  const size =
    measured == null
      ? "Plot size not set"
      : `${formatLength(convertLength(measured.widthM, "m", lengthUnit))} × ${formatLength(convertLength(measured.depthM, "m", lengthUnit))} ${lengthUnit}`;

  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-background px-4 py-3 sm:px-5">
        <div className="mr-auto min-w-0">
          <p className="text-sm font-medium tracking-tight">WB FloorPlan Studio</p>
          <p className="truncate text-xs text-muted-foreground">
            {JURISDICTION_LABEL[plot.jurisdictionId] ?? plot.jurisdictionId}
            {" · "}
            {USE_LABEL[buildingUse] ?? buildingUse}
            {" · "}
            {size}
            {" · "}
            {formatKathaChhatak(plot.areaSqM)}
            {" · "}
            {formatAreaSqM(plot.areaSqM)} sq m / {formatAreaSqFt(plot.areaSqM)} sq ft
            {" · "}
            road {formatLength(convertLength(plot.abuttingRoadWidthM, "m", lengthUnit))} {lengthUnit}{" "}
            {facingFromEdge(plot.frontEdgeIndex)}
            {" · "}
            {floorLabel(floors.length)}
          </p>
        </div>
        <Badge variant="outline">{floorLabel(floors.length)}</Badge>
        <Button type="button" variant="outline" onClick={editPlot}>
          <Pencil />
          Edit Plot
        </Button>
      </header>
      <div className="relative min-h-0 flex-1">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: "radial-gradient(circle, var(--border) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />
        <div
          data-canvas="konva"
          className="absolute inset-4 rounded-xl border border-dashed border-border bg-background/70"
          aria-label="Drawing canvas"
        />
      </div>
    </div>
  );
}
