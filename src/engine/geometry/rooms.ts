/**
 * Axis-aligned rooms in meters. The editor snaps to a quarter-meter grid.
 * Pixels are a canvas concern and do not belong here.
 */

import type { Point } from "@/types/floorplan";

/** Editor grid, in meters. */
export const SNAP_STEP_M = 0.25;

export function snapMeters(value: number, enabled: boolean, step = SNAP_STEP_M): number {
  if (!enabled) {
    return value;
  }
  return Math.round(value / step) * step;
}

/** Snap a size and keep it at least one grid step when snapping is on. */
export function snapSize(value: number, enabled: boolean, step = SNAP_STEP_M): number {
  if (!enabled) {
    return Math.max(value, 0);
  }
  return Math.max(step, snapMeters(value, true, step));
}

/** Counter-clockwise ring of a rectangle. Y increases north. */
export function rectanglePolygon(x: number, y: number, width: number, height: number): Point[] {
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
}
