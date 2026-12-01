/**
 * Plan openings on axis-aligned room edges.
 * Lengths are meters. The edge is the wall centerline the symbol sits on.
 */

import type { Opening, OpeningEdge, Point, Room, SwingDirection, Wall } from "@/types/floorplan";

export const DOOR_WIDTH_M = 0.9;
export const WINDOW_WIDTH_M = 1.2;
export const DEFAULT_SWING: SwingDirection = "inward-left";

/** How close a click must be, in meters, to bind an opening to a wall. */
export const OPENING_HIT_M = 0.55;

const MIN_WIDTH_M = 0.3;

export interface EdgeFrame {
  edge: OpeningEdge;
  origin: Point;
  along: Point;
  inward: Point;
  length: number;
}

export interface EdgeHit {
  room: Room;
  edge: OpeningEdge;
  distance: number;
  /** Distance of the closest point from the edge start. */
  offset: number;
}

export function edgeFrame(room: Room, edge: OpeningEdge): EdgeFrame {
  switch (edge) {
    case "bottom":
      return { edge, origin: { x: room.x, y: room.y }, along: { x: 1, y: 0 }, inward: { x: 0, y: 1 }, length: room.width };
    case "top":
      return {
        edge,
        origin: { x: room.x, y: room.y + room.height },
        along: { x: 1, y: 0 },
        inward: { x: 0, y: -1 },
        length: room.width,
      };
    case "left":
      return { edge, origin: { x: room.x, y: room.y }, along: { x: 0, y: 1 }, inward: { x: 1, y: 0 }, length: room.height };
    case "right":
      return {
        edge,
        origin: { x: room.x + room.width, y: room.y },
        along: { x: 0, y: 1 },
        inward: { x: -1, y: 0 },
        length: room.height,
      };
  }
}

export function nearestEdge(rooms: readonly Room[], point: Point, maxDistance = OPENING_HIT_M): EdgeHit | null {
  let best: EdgeHit | null = null;
  for (const room of rooms) {
    for (const edge of ["bottom", "right", "top", "left"] as const) {
      const frame = edgeFrame(room, edge);
      if (frame.length <= 0) continue;
      const end = add(frame.origin, scale(frame.along, frame.length));
      const projected = projectSegment(point, frame.origin, end);
      if (!best || projected.distance < best.distance) {
        best = { room, edge, distance: projected.distance, offset: projected.offset };
      }
    }
  }
  if (!best || best.distance > maxDistance) return null;
  return best;
}

export function openingOffset(room: Room, edge: OpeningEdge, pointOffset: number, width: number, snap: (value: number) => number): number {
  const length = edgeFrame(room, edge).length;
  const fitted = Math.min(width, length);
  let start = pointOffset - fitted / 2;
  start = snap(start);
  return clamp(start, 0, Math.max(0, length - fitted));
}

export function clampOpening(room: Room, opening: Opening): Opening {
  const length = edgeFrame(room, opening.edge).length;
  const width = clamp(opening.widthMeters, Math.min(MIN_WIDTH_M, length), length);
  const offset = clamp(opening.offsetMeters, 0, Math.max(0, length - width));
  return { ...opening, widthMeters: width, offsetMeters: offset };
}

export interface OpeningSymbol {
  gap: { x: number; y: number; width: number; height: number };
  leaf: [Point, Point] | null;
  arc: Point[];
  glass: [Point, Point][];
}

export function openingSymbol(room: Room, opening: Opening, thicknessM: number): OpeningSymbol {
  const frame = edgeFrame(room, opening.edge);
  const width = opening.widthMeters;
  const offset = opening.offsetMeters;
  const swing = opening.swingDirection ?? DEFAULT_SWING;
  const hingeAtEnd = swing.endsWith("right");
  const outward = swing.startsWith("outward");
  const hingeAlong = hingeAtEnd ? offset + width : offset;
  const closedDir = hingeAtEnd ? scale(frame.along, -1) : frame.along;
  const swingDir = outward ? scale(frame.inward, -1) : frame.inward;
  const hinge = add(frame.origin, scale(frame.along, hingeAlong));
  const latch = add(hinge, scale(closedDir, width));
  const open = add(hinge, scale(swingDir, width));
  const horizontal = frame.edge === "top" || frame.edge === "bottom";
  const gap = horizontal
    ? { x: frame.origin.x + offset, y: frame.origin.y - thicknessM / 2, width, height: thicknessM }
    : { x: frame.origin.x - thicknessM / 2, y: frame.origin.y + offset, width: thicknessM, height: width };

  const glass: [Point, Point][] = [];
  if (opening.type === "window") {
    for (const fraction of [-0.32, 0, 0.32]) {
      const shift = scale(frame.inward, thicknessM * fraction);
      const start = add(add(frame.origin, scale(frame.along, offset)), shift);
      const end = add(start, scale(frame.along, width));
      glass.push([start, end]);
    }
  }

  return {
    gap,
    leaf: opening.type === "door" ? [hinge, open] : null,
    arc: opening.type === "door" ? quarterArc(hinge, latch, open, width) : [],
    glass,
  };
}

export function thicknessOnEdge(room: Room, edge: OpeningEdge, walls: readonly Wall[]): number {
  const frame = edgeFrame(room, edge);
  const mid = add(frame.origin, scale(frame.along, frame.length / 2));
  let best = 0.25;
  let bestDistance = 0.2;
  for (const wall of walls) {
    const distance = projectSegment(mid, wall.start, wall.end).distance;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = wall.thicknessM;
    }
  }
  return best;
}

function quarterArc(hinge: Point, from: Point, to: Point, radius: number): Point[] {
  const start = Math.atan2(from.y - hinge.y, from.x - hinge.x);
  const end = Math.atan2(to.y - hinge.y, to.x - hinge.x);
  let sweep = end - start;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;
  const steps = 14;
  const points: Point[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const angle = start + sweep * (index / steps);
    points.push({ x: hinge.x + Math.cos(angle) * radius, y: hinge.y + Math.sin(angle) * radius });
  }
  return points;
}

function projectSegment(point: Point, start: Point, end: Point): { distance: number; offset: number } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length <= 1e-9) return { distance: Math.hypot(point.x - start.x, point.y - start.y), offset: 0 };
  const raw = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (length * length);
  const t = clamp(raw, 0, 1);
  const closest = { x: start.x + dx * t, y: start.y + dy * t };
  return { distance: Math.hypot(point.x - closest.x, point.y - closest.y), offset: t * length };
}

function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

function scale(point: Point, factor: number): Point {
  return { x: point.x * factor, y: point.y * factor };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
