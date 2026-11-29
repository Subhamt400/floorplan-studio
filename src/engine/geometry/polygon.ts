/**
 * Plan geometry in meters.
 * Polygons are rings: the last vertex joins the first and is not repeated.
 * Counter-clockwise rings are the document contract. Clockwise rings still
 * produce a positive area and an outward normal.
 */

import type { Point, Polygon } from "@/types/floorplan";

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Side of the plot that faces the road, in plan axes (Y increases upward). */
export type PlotSide = "north" | "east" | "south" | "west";

export interface AxisAlignedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Signed area. Positive when the ring is counter-clockwise. */
export function signedArea(polygon: Polygon): number {
  let sum = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    sum += start.x * end.y - end.x * start.y;
  }
  return sum / 2;
}

export function polygonAreaSqM(polygon: Polygon): number {
  return Math.abs(signedArea(polygon));
}

export function boundingBox(polygon: Polygon): BoundingBox | null {
  if (polygon.length === 0) {
    return null;
  }
  let minX = polygon[0].x;
  let minY = polygon[0].y;
  let maxX = polygon[0].x;
  let maxY = polygon[0].y;
  for (const point of polygon) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { minX, minY, maxX, maxY };
}

/** True when the ring is four axis-aligned edges and nothing else. */
export function isAxisAlignedRectangle(polygon: Polygon): boolean {
  if (polygon.length !== 4) {
    return false;
  }
  for (let index = 0; index < 4; index += 1) {
    const start = polygon[index];
    const end = polygon[(index + 1) % 4];
    const dx = Math.abs(end.x - start.x);
    const dy = Math.abs(end.y - start.y);
    const horizontal = dy <= 1e-6 && dx > 1e-6;
    const vertical = dx <= 1e-6 && dy > 1e-6;
    if (!horizontal && !vertical) {
      return false;
    }
  }
  return true;
}

/**
 * Outward normal of edge `edgeIndex`.
 * For a counter-clockwise ring the interior is to the left of travel, so the
 * outward normal is to the right.
 */
export function outwardNormal(polygon: Polygon, edgeIndex: number): Point | null {
  if (polygon.length < 2) {
    return null;
  }
  const start = polygon[edgeIndex];
  const end = polygon[(edgeIndex + 1) % polygon.length];
  if (!start || !end) {
    return null;
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length <= 1e-9) {
    return null;
  }
  const clockwise = signedArea(polygon) < 0;
  if (clockwise) {
    return { x: -dy / length, y: dx / length };
  }
  return { x: dy / length, y: -dx / length };
}

/** Cardinal side an outward normal points toward. Ties prefer east/west. */
export function dominantSide(normal: Point): PlotSide {
  if (Math.abs(normal.x) >= Math.abs(normal.y)) {
    return normal.x >= 0 ? "east" : "west";
  }
  return normal.y >= 0 ? "north" : "south";
}

export interface OpenSpaceInsets {
  front: number;
  rear: number;
  side1: number;
  side2: number;
}

/**
 * Inset a bounding box by open space.
 * Side 1 is the left side when standing in the road looking at the plot.
 * Side 2 is the right side. The rectangle is clamped at zero when the
 * setbacks consume the box.
 */
export function insetFromFront(
  box: BoundingBox,
  front: PlotSide,
  insets: OpenSpaceInsets,
): AxisAlignedRect {
  const plotWidth = box.maxX - box.minX;
  const plotHeight = box.maxY - box.minY;
  const { front: frontInset, rear, side1, side2 } = insets;

  let x = box.minX;
  let y = box.minY;
  let width = plotWidth;
  let height = plotHeight;

  switch (front) {
    case "south":
      x = box.minX + side1;
      y = box.minY + frontInset;
      width = plotWidth - side1 - side2;
      height = plotHeight - frontInset - rear;
      break;
    case "north":
      x = box.minX + side2;
      y = box.minY + rear;
      width = plotWidth - side1 - side2;
      height = plotHeight - frontInset - rear;
      break;
    case "west":
      x = box.minX + frontInset;
      y = box.minY + side2;
      width = plotWidth - frontInset - rear;
      height = plotHeight - side1 - side2;
      break;
    case "east":
      x = box.minX + rear;
      y = box.minY + side1;
      width = plotWidth - frontInset - rear;
      height = plotHeight - side1 - side2;
      break;
  }

  return {
    x,
    y,
    width: Math.max(0, width),
    height: Math.max(0, height),
  };
}
