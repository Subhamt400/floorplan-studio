/**
 * Equality key for the drawing. View flags and compliance stay out, so
 * changing the display unit or the selection does not mark a project unsaved.
 */

import type { BuildingUseGroup } from "@/engine/rules/types";
import type { Floor, Plot, Unit } from "@/types/floorplan";

export interface ProjectRecord {
  projectName?: string;
  plot: Plot;
  buildingUse: BuildingUseGroup;
  floors: Floor[];
  isProjectForSale: boolean;
  units: Unit[];
}

/** Stable text for the fields that count as the drawing, including its name. */
export function projectSignature(record: ProjectRecord): string {
  return JSON.stringify({
    projectName: record.projectName?.trim() || "Untitled",
    plot: record.plot,
    buildingUse: record.buildingUse,
    floors: record.floors,
    units: record.units,
    isProjectForSale: record.isProjectForSale,
  });
}
