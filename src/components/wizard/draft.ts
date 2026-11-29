/**
 * Wizard inputs are display text. This module turns them into the meter-based
 * plot the store and the regulatory engine expect. It does not apply bylaws.
 */

import { boundingBox } from "@/engine/geometry/polygon";
import type { PlotSide } from "@/engine/geometry/polygon";
import {
  CHHATAK_PER_KATHA,
  convertLength,
  sqMToChhatak,
  sqMToSqFt,
  type LengthUnit,
} from "@/engine/geometry/units";
import type { BuildingUseGroup, JurisdictionId } from "@/engine/rules/types";
import type { Floor, Plot } from "@/types/floorplan";

/** Assumed floor-to-floor height so open-space bands can be chosen before walls exist. */
export const FLOOR_TO_FLOOR_M = 3;

export type Facing = PlotSide;

export const FACING_EDGE: Record<Facing, number> = {
  south: 0,
  east: 1,
  north: 2,
  west: 3,
};

export function facingFromEdge(index: number): Facing {
  if (index === 1) return "east";
  if (index === 2) return "north";
  if (index === 3) return "west";
  return "south";
}

export function parsePositive(text: string): number | null {
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  return value;
}

export function formatLength(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function toMeters(text: string, unit: LengthUnit): number | null {
  const value = parsePositive(text);
  if (value == null) {
    return null;
  }
  return convertLength(value, unit, "m");
}

export function rectanglePlot(input: {
  widthM: number;
  depthM: number;
  roadWidthM: number;
  facing: Facing;
  jurisdictionId: JurisdictionId;
}): Plot {
  const { widthM, depthM, roadWidthM, facing, jurisdictionId } = input;
  return {
    id: "plot",
    name: "Plot",
    boundary: [
      { x: 0, y: 0 },
      { x: widthM, y: 0 },
      { x: widthM, y: depthM },
      { x: 0, y: depthM },
    ],
    frontEdgeIndex: FACING_EDGE[facing],
    areaSqM: widthM * depthM,
    abuttingRoadWidthM: roadWidthM,
    jurisdictionId,
  };
}

export function floorsForCount(count: number): Floor[] {
  return Array.from({ length: count }, (_, level) => ({
    id: `floor-${level}`,
    name: level === 0 ? "Ground" : `Floor ${level}`,
    level,
    elevationM: level * FLOOR_TO_FLOOR_M,
    heightM: FLOOR_TO_FLOOR_M,
    walls: [],
    rooms: [],
    openings: [],
  }));
}

export function floorLabel(count: number): string {
  if (count <= 1) return "G";
  return `G+${count - 1}`;
}

export function formatAreaSqM(sqM: number): string {
  return formatMeasure(sqM);
}

export function formatAreaSqFt(sqM: number): string {
  return formatMeasure(sqMToSqFt(sqM));
}

/** Whole Katha plus remaining Chhatak, rounded to the nearest Chhatak. */
export function formatKathaChhatak(sqM: number): string {
  const total = Math.max(0, Math.round(sqMToChhatak(sqM)));
  const katha = Math.floor(total / CHHATAK_PER_KATHA);
  const chhatak = total % CHHATAK_PER_KATHA;
  if (katha === 0) return `${chhatak} Chhatak`;
  if (chhatak === 0) return `${katha} Katha`;
  return `${katha} Katha ${chhatak} Chhatak`;
}

export function measurePlot(plot: Plot): { widthM: number; depthM: number } | null {
  const box = boundingBox(plot.boundary);
  if (!box) return null;
  const widthM = box.maxX - box.minX;
  const depthM = box.maxY - box.minY;
  if (widthM <= 0 || depthM <= 0) return null;
  return { widthM, depthM };
}

function formatMeasure(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value);
}

export type { BuildingUseGroup };
