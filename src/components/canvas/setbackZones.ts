/**
 * Mandatory open-space bands inside a plot's bounding box.
 * Side 1 is the left side when standing in the road looking at the plot.
 * Side 2 is the right side. Bands meet at corners without overlapping.
 */

import type { BoundingBox, OpenSpaceInsets, PlotSide } from "@/engine/geometry/polygon";

export interface SetbackZone {
  key: "front" | "rear" | "side1" | "side2";
  x: number;
  y: number;
  width: number;
  height: number;
}

export function setbackZones(box: BoundingBox, front: PlotSide, insets: OpenSpaceInsets): SetbackZone[] {
  const plotWidth = box.maxX - box.minX;
  const plotHeight = box.maxY - box.minY;
  const { front: frontInset, rear, side1, side2 } = insets;
  const zones: SetbackZone[] = [];

  const push = (zone: SetbackZone) => {
    if (zone.width > 0.02 && zone.height > 0.02) {
      zones.push(zone);
    }
  };

  switch (front) {
    case "south":
      push({ key: "front", x: box.minX, y: box.minY, width: plotWidth, height: frontInset });
      push({ key: "rear", x: box.minX, y: box.maxY - rear, width: plotWidth, height: rear });
      push({
        key: "side1",
        x: box.minX,
        y: box.minY + frontInset,
        width: side1,
        height: plotHeight - frontInset - rear,
      });
      push({
        key: "side2",
        x: box.maxX - side2,
        y: box.minY + frontInset,
        width: side2,
        height: plotHeight - frontInset - rear,
      });
      break;
    case "north":
      push({ key: "front", x: box.minX, y: box.maxY - frontInset, width: plotWidth, height: frontInset });
      push({ key: "rear", x: box.minX, y: box.minY, width: plotWidth, height: rear });
      push({
        key: "side1",
        x: box.maxX - side1,
        y: box.minY + rear,
        width: side1,
        height: plotHeight - frontInset - rear,
      });
      push({
        key: "side2",
        x: box.minX,
        y: box.minY + rear,
        width: side2,
        height: plotHeight - frontInset - rear,
      });
      break;
    case "west":
      push({ key: "front", x: box.minX, y: box.minY, width: frontInset, height: plotHeight });
      push({ key: "rear", x: box.maxX - rear, y: box.minY, width: rear, height: plotHeight });
      push({
        key: "side1",
        x: box.minX + frontInset,
        y: box.maxY - side1,
        width: plotWidth - frontInset - rear,
        height: side1,
      });
      push({
        key: "side2",
        x: box.minX + frontInset,
        y: box.minY,
        width: plotWidth - frontInset - rear,
        height: side2,
      });
      break;
    case "east":
      push({ key: "front", x: box.maxX - frontInset, y: box.minY, width: frontInset, height: plotHeight });
      push({ key: "rear", x: box.minX, y: box.minY, width: rear, height: plotHeight });
      push({
        key: "side1",
        x: box.minX + rear,
        y: box.minY,
        width: plotWidth - frontInset - rear,
        height: side1,
      });
      push({
        key: "side2",
        x: box.minX + rear,
        y: box.maxY - side2,
        width: plotWidth - frontInset - rear,
        height: side2,
      });
      break;
  }

  return zones;
}
