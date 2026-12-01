/**
 * Persisted floor-plan document.
 *
 * Coordinates, lengths, thicknesses, and areas in this model are meters or
 * square meters. Display conversion lives in `src/engine/geometry/units.ts`.
 * Regulatory checks are not stored here; the engine derives them.
 *
 * Walls always record `kind` and `thicknessM` so Phase 2 can compute WB RERA
 * carpet area from the same document. Carpet area itself is not calculated yet.
 */

import type { BuildingUseGroup, JurisdictionId } from "@/engine/rules/types";

/** Plan coordinate in meters. Origin and axis direction are project-defined; Y increases upward. */
export interface Point {
  x: number;
  y: number;
}

/**
 * A closed ring of plan points, in meters.
 * Vertices are ordered counter-clockwise. The ring is not repeated: the last
 * vertex joins the first. At least three vertices are required.
 */
export type Polygon = readonly Point[];

/**
 * Site boundary the municipal checks measure against.
 * `frontEdgeIndex` selects the edge that abuts the road. Edge `i` runs from
 * `boundary[i]` to `boundary[(i + 1) % length]`.
 */
export interface Plot {
  id: string;
  /** Survey or owner label. Not used by the engine. */
  name: string;
  boundary: Polygon;
  frontEdgeIndex: number;
  /** Recorded plot area in square meters. The engine may check this against `boundary`. */
  areaSqM: number;
  /** Width of the road touching the front edge, in meters. Setback and FAR bands depend on it. */
  abuttingRoadWidthM: number;
  jurisdictionId: JurisdictionId;
}

/**
 * `external` walls enclose the building and count in RERA carpet-area deductions.
 * `internal_partition` walls divide space inside that shell and are excluded
 * from the external-wall deduction. Thickness is always stored, in meters,
 * for both kinds — it is not a stroke width.
 */
export type WallKind = "external" | "internal_partition";

/**
 * Straight wall segment.
 * `start` and `end` are the centerline in meters. Faces sit `thicknessM / 2`
 * to either side of that centerline. Openings reference the wall by `id`.
 */
export interface Wall {
  id: string;
  kind: WallKind;
  /** Wall thickness in meters. Must be greater than zero. */
  thicknessM: number;
  start: Point;
  end: Point;
  /**
   * Set when the editor overrides the automatic perimeter rule.
   * Absent or false means `kind` was inferred from the room footprint.
   */
  manual?: boolean;
}

/** Door or window cut into a room edge. Both are openings so the plan symbol and a later schedule can share one list. */
export type OpeningType = "door" | "window";

/** Room edge in plan. Top is north, right is east, bottom is south, left is west. */
export type OpeningEdge = "top" | "right" | "bottom" | "left";

/**
 * Which way a door leaf opens.
 * `left` hinges at the start of the edge (west on horizontal edges, south on vertical edges).
 * `right` hinges at the other jamb. Inward swings into the room.
 */
export type SwingDirection = "inward-left" | "inward-right" | "outward-left" | "outward-right";

/**
 * An opening on one room edge.
 * `offsetMeters` is the distance from the edge start to the opening start.
 * Horizontal edges start at the west end. Vertical edges start at the south end.
 * `widthMeters` is the clear width along that edge.
 */
export interface Opening {
  id: string;
  roomId: string;
  edge: OpeningEdge;
  type: OpeningType;
  offsetMeters: number;
  widthMeters: number;
  swingDirection?: SwingDirection;
}

/**
 * How a room is counted for WB RERA.
 * `common` rooms are shared (stairs, parking, lobbies) and are not assigned to a unit.
 */
export type SpaceCategory = "habitable" | "balcony" | "terrace" | "common";

/**
 * One dwelling or shop on a floor. Rooms point at a unit with `Room.unitId`.
 */
export interface Unit {
  id: string;
  name: string;
  floorId: string;
}

/**
 * A named space on one floor, stored as an axis-aligned rectangle in meters.
 * `x` and `y` are the south-west corner. `width` runs east, `height` runs north.
 * `polygon` is that same rectangle, counter-clockwise, so a later carpet-area
 * calculation can use the outline without a second coordinate system.
 */
export interface Room {
  id: string;
  name: string;
  /** Preset key. Drives the inspector type and the canvas fill. */
  kind: string;
  /** Flat fill color for the plan. Breach styling replaces it while the room is illegal. */
  color: string;
  /** RERA treatment. Staircase and parking presets start as `common`. */
  spaceCategory: SpaceCategory;
  /** Owning unit. Null when the room is common or not assigned yet. */
  unitId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  polygon: Polygon;
}

/**
 * One storey.
 * `elevationM` is the finished-floor level relative to the plot datum.
 * `heightM` is the floor-to-floor height. Both are meters.
 * Walls, rooms, and openings on this floor reference only each other.
 */
export interface Floor {
  id: string;
  name: string;
  level: number;
  elevationM: number;
  heightM: number;
  walls: Wall[];
  rooms: Room[];
  openings: Opening[];
}

/**
 * The editable document.
 * `schemaVersion` is 1 for Phase 1. Phase 2 (RERA) must extend this model
 * without dropping `Wall.kind` or `Wall.thicknessM`.
 * Compliance results are computed by `src/engine` and are not part of this state.
 */
export interface ProjectState {
  schemaVersion: 1;
  id: string;
  name: string;
  plot: Plot;
  useGroup: BuildingUseGroup;
  floors: Floor[];
  /** Floor shown in the editor. Always an id present in `floors` once a project exists. */
  activeFloorId: string;
}
