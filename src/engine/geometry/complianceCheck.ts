/**
 * Live room check against the municipal envelope.
 * Lengths and areas are meters and square meters. This does not read the rule
 * books; the caller passes the envelope `evaluatePlotCompliance` already produced.
 */

import type { BuildableEnvelope } from "@/engine/rules/types";
import type { Floor, Room } from "@/types/floorplan";

const EDGE_EPSILON_M = 1e-4;

export interface RoomCompliance {
  /** Rooms on the active floor whose rectangle leaves the buildable envelope. */
  breachingRoomIds: string[];
  /** Sum of room areas on the ground floor (lowest level). */
  usedGroundCoverageSqm: number;
  /** Ground-floor room area as a percentage of plot area. */
  usedGroundCoveragePct: number;
  /** Sum of room areas on every floor. */
  usedBuiltUpAreaSqm: number;
  /** Total room area divided by plot area. */
  usedFar: number;
}

export function checkFloorCompliance(
  activeFloorRooms: readonly Room[],
  floors: readonly Floor[],
  plotAreaSqM: number,
  buildableEnvelope: BuildableEnvelope,
): RoomCompliance {
  const breachingRoomIds = activeFloorRooms
    .filter((room) => roomLeavesEnvelope(room, buildableEnvelope))
    .map((room) => room.id);

  const ground = groundFloor(floors);
  const usedGroundCoverageSqm = sumRoomArea(ground?.rooms ?? []);
  const usedBuiltUpAreaSqm = floors.reduce((total, floor) => total + sumRoomArea(floor.rooms), 0);
  const plot = plotAreaSqM > 0 ? plotAreaSqM : 0;

  return {
    breachingRoomIds,
    usedGroundCoverageSqm,
    usedGroundCoveragePct: plot === 0 ? 0 : (usedGroundCoverageSqm / plot) * 100,
    usedBuiltUpAreaSqm,
    usedFar: plot === 0 ? 0 : usedBuiltUpAreaSqm / plot,
  };
}

export function roomAreaSqM(room: Room): number {
  const bounds = roomBounds(room);
  return Math.max(0, bounds.width) * Math.max(0, bounds.height);
}

function sumRoomArea(rooms: readonly Room[]): number {
  return rooms.reduce((total, room) => total + roomAreaSqM(room), 0);
}

function groundFloor(floors: readonly Floor[]): Floor | undefined {
  if (floors.length === 0) {
    return undefined;
  }
  return floors.reduce((lowest, floor) => (floor.level < lowest.level ? floor : lowest));
}

function roomLeavesEnvelope(room: Room, envelope: BuildableEnvelope): boolean {
  const bounds = roomBounds(room);
  if (bounds.width <= 0 || bounds.height <= 0) {
    return false;
  }
  const right = bounds.x + bounds.width;
  const top = bounds.y + bounds.height;
  const envelopeRight = envelope.x + envelope.width;
  const envelopeTop = envelope.y + envelope.height;
  return (
    bounds.x < envelope.x - EDGE_EPSILON_M ||
    bounds.y < envelope.y - EDGE_EPSILON_M ||
    right > envelopeRight + EDGE_EPSILON_M ||
    top > envelopeTop + EDGE_EPSILON_M
  );
}

function roomBounds(room: Room): { x: number; y: number; width: number; height: number } {
  if (Number.isFinite(room.x) && Number.isFinite(room.y) && Number.isFinite(room.width) && Number.isFinite(room.height)) {
    return { x: room.x, y: room.y, width: room.width, height: room.height };
  }
  if (room.polygon.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = room.polygon[0].x;
  let minY = room.polygon[0].y;
  let maxX = room.polygon[0].x;
  let maxY = room.polygon[0].y;
  for (const point of room.polygon) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
