/**
 * Plot-limit lookup. Every bylaw number comes from the JSON rule book for the
 * plot's jurisdiction. This module selects a row and applies it in meters.
 */

import {
  boundingBox,
  dominantSide,
  insetFromFront,
  isAxisAlignedRectangle,
  outwardNormal,
  polygonAreaSqM,
  type PlotSide,
} from "@/engine/geometry/polygon";
import type { Floor, Plot } from "@/types/floorplan";
import { getRuleBook } from "./books";
import type {
  BuildingUseGroup,
  FarBand,
  GroundCoverageBand,
  PlotComplianceEvaluation,
  RegulatoryUseGroup,
  RuleInterval,
  SetbackBand,
  SetbackSpec,
  UseGroupSelector,
} from "./types";

interface MappedUse {
  group: RegulatoryUseGroup;
  warning?: string;
}

/**
 * Height from plot datum (street / ground level) to the top of the highest floor.
 * Floors below the datum do not add height.
 */
export function buildingHeightM(floors: readonly Floor[]): number {
  if (floors.length === 0) {
    return 0;
  }
  return Math.max(0, ...floors.map((floor) => floor.elevationM + floor.heightM));
}

export function evaluatePlotCompliance(
  plot: Plot,
  buildingUse: BuildingUseGroup,
  floors: readonly Floor[],
): PlotComplianceEvaluation {
  const book = getRuleBook(plot.jurisdictionId);
  const warnings: string[] = [];
  const mapped = toRegulatoryUse(buildingUse);
  if (mapped.warning) {
    warnings.push(mapped.warning);
  }

  const heightM = buildingHeightM(floors);
  if (floors.length === 0) {
    warnings.push(
      "No floors are defined, so building height is taken as 0 m and the lowest open-space band applies.",
    );
  }

  const areaSqM = resolveAreaSqM(plot, warnings);
  const coverage = pickCoverage(book.groundCoverage, mapped.group, areaSqM);
  const far = pickFar(book.far, mapped.group, plot.abuttingRoadWidthM, areaSqM);
  const setbackBand = pickSetback(book.setbacks, mapped.group, heightM, areaSqM);

  const maxGroundCoveragePct = coverage ? coveragePercent(coverage, areaSqM) : 0;
  const maxFar = far?.maxFar ?? 0;
  const setbacks = setbackBand
    ? {
        front: resolveSetback(setbackBand.front, heightM),
        rear: resolveSetback(setbackBand.rear, heightM),
        side1: resolveSetback(setbackBand.side1, heightM),
        side2: resolveSetback(setbackBand.side2, heightM),
      }
    : { front: 0, rear: 0, side1: 0, side2: 0 };

  if (!coverage) {
    warnings.push("No ground-coverage row matches this plot size and use.");
  }
  if (!far) {
    warnings.push("No FAR row matches this road width and use.");
  }
  if (!setbackBand) {
    warnings.push("No open-space row matches this building height and use.");
  }
  if (maxFar === 0) {
    const access = book.accessWarnings.find((row) => matchesUse(row.useGroup, mapped.group));
    if (access) {
      warnings.push(access.warning);
    }
  }

  const envelope = buildableEnvelope(plot, setbacks, warnings);
  const blocked = noBuildableWarning(envelope, setbacks);
  if (blocked) {
    warnings.push(blocked);
  }

  return {
    setbacks: {
      front: roundMeters(setbacks.front),
      rear: roundMeters(setbacks.rear),
      side1: roundMeters(setbacks.side1),
      side2: roundMeters(setbacks.side2),
    },
    maxGroundCoveragePct: roundTo(maxGroundCoveragePct, 2),
    maxGroundFootprintSqm: roundTo(areaSqM * (maxGroundCoveragePct / 100), 3),
    maxFar,
    maxBuiltUpAreaSqm: roundTo(areaSqM * maxFar, 3),
    buildableEnvelope: {
      x: roundMeters(envelope.x),
      y: roundMeters(envelope.y),
      width: roundMeters(envelope.width),
      height: roundMeters(envelope.height),
    },
    warnings,
  };
}

function toRegulatoryUse(use: BuildingUseGroup): MappedUse {
  switch (use) {
    case "residential":
      return { group: "residential" };
    case "commercial":
    case "business":
    case "mercantile":
    case "institutional":
    case "assembly":
      return { group: "commercial" };
    case "educational":
      return {
        group: "commercial",
        warning:
          "Educational occupancy has its own schedule. This phase evaluates it with the commercial tables.",
      };
    case "industrial":
    case "storage":
      return { group: "industrial" };
    case "hazardous":
      return {
        group: "industrial",
        warning: "Hazardous occupancy is evaluated with the industrial tables in this phase.",
      };
    case "mixed":
      return { group: "mixed" };
  }
}

function resolveAreaSqM(plot: Plot, warnings: string[]): number {
  if (plot.areaSqM > 0) {
    return plot.areaSqM;
  }
  const measured = polygonAreaSqM(plot.boundary);
  if (measured > 0) {
    warnings.push("Plot area was not set, so FAR and coverage use the boundary area.");
  }
  return measured;
}

function matchesUse(selector: UseGroupSelector, use: RegulatoryUseGroup): boolean {
  return Array.isArray(selector) ? selector.includes(use) : selector === use;
}

function intervalContains(interval: RuleInterval, value: number): boolean {
  const aboveMin = interval.minExclusive ? value > interval.min : value >= interval.min;
  if (!aboveMin) {
    return false;
  }
  if (interval.max == null) {
    return true;
  }
  return interval.maxExclusive ? value < interval.max : value <= interval.max;
}

function intervalSpan(interval: RuleInterval | undefined): number {
  if (!interval) {
    return Number.POSITIVE_INFINITY;
  }
  const max = interval.max ?? Number.POSITIVE_INFINITY;
  return max - interval.min;
}

function pickCoverage(
  bands: readonly GroundCoverageBand[],
  use: RegulatoryUseGroup,
  areaSqM: number,
): GroundCoverageBand | undefined {
  return tightest(
    bands.filter((band) => matchesUse(band.useGroup, use) && intervalContains(band.plotArea, areaSqM)),
    (band) => intervalSpan(band.plotArea),
  );
}

function pickFar(
  bands: readonly FarBand[],
  use: RegulatoryUseGroup,
  roadWidthM: number,
  areaSqM: number,
): FarBand | undefined {
  return tightest(
    bands.filter((band) => {
      if (!matchesUse(band.useGroup, use) || !intervalContains(band.roadWidth, roadWidthM)) {
        return false;
      }
      return band.plotArea == null || intervalContains(band.plotArea, areaSqM);
    }),
    (band) => intervalSpan(band.plotArea) * 1_000_000 + intervalSpan(band.roadWidth),
  );
}

function pickSetback(
  bands: readonly SetbackBand[],
  use: RegulatoryUseGroup,
  heightM: number,
  areaSqM: number,
): SetbackBand | undefined {
  return tightest(
    bands.filter((band) => {
      if (!matchesUse(band.useGroup, use) || !intervalContains(band.height, heightM)) {
        return false;
      }
      return band.plotArea == null || intervalContains(band.plotArea, areaSqM);
    }),
    (band) => intervalSpan(band.plotArea) * 1_000_000 + intervalSpan(band.height),
  );
}

function tightest<T>(matches: readonly T[], rank: (item: T) => number): T | undefined {
  return matches.reduce<T | undefined>((best, item) => {
    if (!best || rank(item) < rank(best)) {
      return item;
    }
    return best;
  }, undefined);
}

function coveragePercent(band: GroundCoverageBand, areaSqM: number): number {
  if (band.interpolateToPct == null || band.plotArea.max == null) {
    return band.maxGroundCoveragePct;
  }
  const span = band.plotArea.max - band.plotArea.min;
  if (span <= 0) {
    return band.maxGroundCoveragePct;
  }
  const t = (areaSqM - band.plotArea.min) / span;
  return band.maxGroundCoveragePct + (band.interpolateToPct - band.maxGroundCoveragePct) * t;
}

function resolveSetback(spec: SetbackSpec, heightM: number): number {
  let value = spec.pctOfHeight != null ? spec.pctOfHeight * heightM : (spec.meters ?? 0);
  if (spec.minM != null) {
    value = Math.max(value, spec.minM);
  }
  if (spec.maxM != null) {
    value = Math.min(value, spec.maxM);
  }
  return value;
}

function buildableEnvelope(
  plot: Plot,
  setbacks: PlotComplianceEvaluation["setbacks"],
  warnings: string[],
): PlotComplianceEvaluation["buildableEnvelope"] {
  const box = boundingBox(plot.boundary);
  if (!box || plot.boundary.length < 3) {
    warnings.push("The plot boundary needs at least three corners before a buildable envelope can be drawn.");
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  if (!isAxisAlignedRectangle(plot.boundary)) {
    warnings.push(
      "The buildable envelope is the road-side inset of the plot bounding box. A non-rectangular boundary is not offset edge by edge yet.",
    );
  }

  const front = frontSide(plot, warnings);
  return insetFromFront(box, front, setbacks);
}

function frontSide(plot: Plot, warnings: string[]): PlotSide {
  const normal = outwardNormal(plot.boundary, plot.frontEdgeIndex);
  if (!normal) {
    warnings.push("The front edge is missing, so the road is assumed along the south side of the plot.");
    return "south";
  }
  return dominantSide(normal);
}

function noBuildableWarning(
  envelope: PlotComplianceEvaluation["buildableEnvelope"],
  setbacks: PlotComplianceEvaluation["setbacks"],
): string | null {
  const widthGone = envelope.width <= 0;
  const depthGone = envelope.height <= 0;
  if (!widthGone && !depthGone) {
    return null;
  }
  const which = widthGone && depthGone ? "width and depth" : widthGone ? "width" : "depth";
  return `Setbacks leave no buildable ${which}: front ${formatMeters(setbacks.front)} m, rear ${formatMeters(setbacks.rear)} m, side 1 ${formatMeters(setbacks.side1)} m, side 2 ${formatMeters(setbacks.side2)} m.`;
}

function formatMeters(value: number): string {
  return String(roundTo(value, 2));
}

/** Millimetre precision. Rule tables are coarser than this; it only drops binary dust. */
function roundMeters(value: number): number {
  return roundTo(value, 3);
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
