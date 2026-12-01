/**
 * Wall centerlines for axis-aligned rooms.
 * A room edge is the centerline. Thickness sits half inside and half outside.
 * An edge used by one room is the building perimeter (external, 250 mm).
 * An edge shared by two or more rooms is a partition (125 mm).
 * A manual wall keeps its kind when the same centerline is rebuilt.
 */

import type { Point, Room, Wall, WallKind } from "@/types/floorplan";

/** External wall thickness, meters. 250 mm. */
export const EXTERNAL_WALL_THICKNESS_M = 0.25;

/** Internal partition thickness, meters. 125 mm. */
export const PARTITION_WALL_THICKNESS_M = 0.125;

const QUANT = 10000;
const MIN_LENGTH_M = 1e-4;

export type RoomSide = "south" | "east" | "north" | "west";

export function thicknessFor(kind: WallKind): number {
  return kind === "external" ? EXTERNAL_WALL_THICKNESS_M : PARTITION_WALL_THICKNESS_M;
}

export function resolveWalls(rooms: readonly Room[], previous: readonly Wall[] = []): Wall[] {
  const manual = new Map<string, Wall>();
  for (const wall of previous) {
    if (wall.manual) manual.set(wallKey(wall), wall);
  }
  return buildAutoWalls(rooms).map((wall) => {
    const kept = manual.get(wallKey(wall));
    if (!kept) return wall;
    return {
      ...wall,
      kind: kept.kind,
      thicknessM: thicknessFor(kept.kind),
      manual: true,
    };
  });
}

export function wallBounds(wall: Wall): { x: number; y: number; width: number; height: number } {
  const thickness = wall.thicknessM;
  const extend = thickness / 2;
  const horizontal = Math.abs(wall.start.y - wall.end.y) <= MIN_LENGTH_M;
  if (horizontal) {
    const x0 = Math.min(wall.start.x, wall.end.x);
    const x1 = Math.max(wall.start.x, wall.end.x);
    return {
      x: x0 - extend,
      y: wall.start.y - thickness / 2,
      width: x1 - x0 + extend * 2,
      height: thickness,
    };
  }
  const y0 = Math.min(wall.start.y, wall.end.y);
  const y1 = Math.max(wall.start.y, wall.end.y);
  return {
    x: wall.start.x - thickness / 2,
    y: y0 - extend,
    width: thickness,
    height: y1 - y0 + extend * 2,
  };
}

export function wallsOnRoom(room: Room, walls: readonly Wall[]): { wall: Wall; side: RoomSide }[] {
  return walls.flatMap((wall) => {
    const side = sideOfWall(room, wall);
    return side ? [{ wall, side }] : [];
  });
}

function buildAutoWalls(rooms: readonly Room[]): Wall[] {
  const horizontal = new Map<number, Span[]>();
  const vertical = new Map<number, Span[]>();
  for (const room of rooms) {
    if (room.width <= MIN_LENGTH_M || room.height <= MIN_LENGTH_M) continue;
    const x0 = quantize(room.x);
    const y0 = quantize(room.y);
    const x1 = quantize(room.x + room.width);
    const y1 = quantize(room.y + room.height);
    pushSpan(horizontal, y0, x0, x1, room.id);
    pushSpan(horizontal, y1, x0, x1, room.id);
    pushSpan(vertical, x0, y0, y1, room.id);
    pushSpan(vertical, x1, y0, y1, room.id);
  }

  const walls: Wall[] = [];
  for (const [y, spans] of horizontal) {
    for (const segment of atomicSegments(spans)) {
      walls.push(makeWall("h", y, segment.start, segment.end, segment.roomIds.length > 1));
    }
  }
  for (const [x, spans] of vertical) {
    for (const segment of atomicSegments(spans)) {
      walls.push(makeWall("v", x, segment.start, segment.end, segment.roomIds.length > 1));
    }
  }
  return walls;
}

interface Span {
  start: number;
  end: number;
  roomId: string;
}

function pushSpan(groups: Map<number, Span[]>, fixed: number, start: number, end: number, roomId: string) {
  const span = { start: Math.min(start, end), end: Math.max(start, end), roomId };
  if (span.end - span.start <= MIN_LENGTH_M) return;
  const list = groups.get(fixed);
  if (list) list.push(span);
  else groups.set(fixed, [span]);
}

function atomicSegments(spans: readonly Span[]): { start: number; end: number; roomIds: string[] }[] {
  const cuts = [...new Set(spans.flatMap((span) => [span.start, span.end]))].sort((a, b) => a - b);
  const segments: { start: number; end: number; roomIds: string[] }[] = [];
  for (let index = 0; index < cuts.length - 1; index += 1) {
    const start = cuts[index];
    const end = cuts[index + 1];
    if (end - start <= MIN_LENGTH_M) continue;
    const mid = (start + end) / 2;
    const roomIds = [...new Set(spans.filter((span) => span.start < mid && span.end > mid).map((span) => span.roomId))];
    if (roomIds.length === 0) continue;
    segments.push({ start, end, roomIds });
  }
  return segments;
}

function makeWall(axis: "h" | "v", fixed: number, start: number, end: number, shared: boolean): Wall {
  const kind: WallKind = shared ? "internal_partition" : "external";
  const a: Point = axis === "h" ? { x: start, y: fixed } : { x: fixed, y: start };
  const b: Point = axis === "h" ? { x: end, y: fixed } : { x: fixed, y: end };
  const wall: Wall = {
    id: `wall-${axis}-${fixed}-${start}-${end}`,
    kind,
    thicknessM: thicknessFor(kind),
    start: a,
    end: b,
  };
  return wall;
}

function wallKey(wall: Wall): string {
  return wall.id;
}

function sideOfWall(room: Room, wall: Wall): RoomSide | null {
  const midX = (wall.start.x + wall.end.x) / 2;
  const midY = (wall.start.y + wall.end.y) / 2;
  const x1 = room.x + room.width;
  const y1 = room.y + room.height;
  const onX = midX >= room.x - MIN_LENGTH_M && midX <= x1 + MIN_LENGTH_M;
  const onY = midY >= room.y - MIN_LENGTH_M && midY <= y1 + MIN_LENGTH_M;
  if (onX && Math.abs(midY - room.y) <= MIN_LENGTH_M) return "south";
  if (onX && Math.abs(midY - y1) <= MIN_LENGTH_M) return "north";
  if (onY && Math.abs(midX - room.x) <= MIN_LENGTH_M) return "west";
  if (onY && Math.abs(midX - x1) <= MIN_LENGTH_M) return "east";
  return null;
}

function quantize(value: number): number {
  return Math.round(value * QUANT) / QUANT;
}
