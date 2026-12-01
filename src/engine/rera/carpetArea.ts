/**
 * Per-unit areas for a WB RERA disclosure.
 *
 * Room rectangles are wall centerlines. Half of each wall's thickness lies
 * inside that rectangle. External walls (250 mm unless the plan says otherwise)
 * are removed from carpet. Internal partitions (125 mm) stay in carpet:
 * each adjoining room already holds one half, and a half with no habitable
 * neighbour in the same unit is added so the wall is counted once.
 *
 * Balcony and verandah rooms are exclusive balcony. Terrace rooms are exclusive
 * terrace and are not part of built-up. Stair, lift, lobby, and corridor rooms
 * form the common pool, shared in proportion to carpet.
 */

import { resolveWalls, wallsOnRoom } from "@/engine/geometry/walls";
import type { Floor, Room, SpaceCategory, Wall } from "@/types/floorplan";

export interface ReraUnit {
  id: string;
  /** Rooms on any floor that belong to this unit. The first unit to list a room owns it. */
  roomIds: readonly string[];
}

export interface UnitReraAreas {
  unitId: string;
  /** Habitable and service rooms, plus their internal partitions, excluding external walls. */
  reraCarpetAreaSqm: number;
  /** Balcony and verandah rooms assigned to the unit. */
  exclusiveBalconySqm: number;
  /** Terrace rooms assigned to the unit. Not included in built-up. */
  exclusiveTerraceSqm: number;
  /** Carpet, plus the external walls around those carpet rooms, plus exclusive balcony. */
  builtUpAreaSqm: number;
  /** This unit's share of every common room, weighted by carpet. */
  commonAreaShareSqm: number;
}

/** How a room kind is treated. `other` (for example parking) is omitted from every total. */
export type ReraSpaceClass = "carpet" | "balcony" | "terrace" | "common" | "other";

const BALCONY_KINDS = new Set(["balcony", "verandah", "veranda"]);
const TERRACE_KINDS = new Set(["terrace"]);
const COMMON_KINDS = new Set(["common", "staircase", "stair", "lift", "lobby", "corridor", "passage"]);

/** Prefer the room's space category. Fall back to the preset name for older kinds. */
export function classOfRoom(room: { kind: string; spaceCategory?: SpaceCategory }): ReraSpaceClass {
  switch (room.spaceCategory) {
    case "habitable":
      return "carpet";
    case "balcony":
      return "balcony";
    case "terrace":
      return "terrace";
    case "common":
      return "common";
    default:
      return classifyReraSpace(room.kind);
  }
}

export function classifyReraSpace(kind: string): ReraSpaceClass {
  const key = kind.trim().toLowerCase();
  if (BALCONY_KINDS.has(key)) return "balcony";
  if (TERRACE_KINDS.has(key)) return "terrace";
  if (COMMON_KINDS.has(key)) return "common";
  if (key === "parking" || key === "car-parking") return "other";
  return "carpet";
}

export function calculateUnitReraAreas(floors: readonly Floor[], units: readonly ReraUnit[]): UnitReraAreas[] {
  const rooms = floors.flatMap((floor) => floor.rooms);
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const owner = new Map<string, string>();
  for (const unit of units) {
    for (const roomId of unit.roomIds) {
      if (!roomById.has(roomId) || owner.has(roomId)) continue;
      owner.set(roomId, unit.id);
    }
  }

  const measured = new Map<string, RoomMeasure>();
  for (const floor of floors) {
    const walls = resolveWalls(floor.rooms, floor.walls);
    const users = roomsUsingWall(floor.rooms, walls);
    for (const room of floor.rooms) {
      measured.set(room.id, measureRoom(room, walls, users));
    }
  }

  const carpetByUnit = new Map<string, number>();
  const balconyByUnit = new Map<string, number>();
  const terraceByUnit = new Map<string, number>();
  const externalByUnit = new Map<string, number>();
  for (const unit of units) {
    carpetByUnit.set(unit.id, 0);
    balconyByUnit.set(unit.id, 0);
    terraceByUnit.set(unit.id, 0);
    externalByUnit.set(unit.id, 0);
  }

  for (const [roomId, unitId] of owner) {
    const room = roomById.get(roomId);
    const measure = measured.get(roomId);
    if (!room || !measure) continue;
    const space = classOfRoom(room);
    if (space === "balcony") balconyByUnit.set(unitId, (balconyByUnit.get(unitId) ?? 0) + planArea(room));
    else if (space === "terrace") terraceByUnit.set(unitId, (terraceByUnit.get(unitId) ?? 0) + planArea(room));
    else if (space === "carpet") {
      carpetByUnit.set(unitId, (carpetByUnit.get(unitId) ?? 0) + carpetOf(measure, unitId, owner, roomById));
      externalByUnit.set(unitId, (externalByUnit.get(unitId) ?? 0) + measure.externalSqm);
    }
  }

  let commonSqm = 0;
  for (const room of rooms) {
    if (classOfRoom(room) === "common") commonSqm += planArea(room);
  }
  const carpetTotal = units.reduce((sum, unit) => sum + (carpetByUnit.get(unit.id) ?? 0), 0);

  return units.map((unit) => {
    const carpet = carpetByUnit.get(unit.id) ?? 0;
    const balcony = balconyByUnit.get(unit.id) ?? 0;
    const terrace = terraceByUnit.get(unit.id) ?? 0;
    const external = externalByUnit.get(unit.id) ?? 0;
    const share = carpetTotal > 0 ? commonSqm * (carpet / carpetTotal) : 0;
    return {
      unitId: unit.id,
      reraCarpetAreaSqm: carpet,
      exclusiveBalconySqm: balcony,
      exclusiveTerraceSqm: terrace,
      builtUpAreaSqm: carpet + external + balcony,
      commonAreaShareSqm: share,
    };
  });
}

interface PartitionHalf {
  wallId: string;
  halfSqm: number;
  otherRoomIds: readonly string[];
}

interface RoomMeasure {
  /** Centerline area with external-wall halves removed and partition halves kept. */
  carpetBaseSqm: number;
  externalSqm: number;
  partitionHalves: PartitionHalf[];
}

function carpetOf(
  measure: RoomMeasure,
  unitId: string,
  owner: ReadonlyMap<string, string>,
  roomById: ReadonlyMap<string, Room>,
): number {
  let area = measure.carpetBaseSqm;
  for (const half of measure.partitionHalves) {
    const heldByNeighbour = half.otherRoomIds.some((roomId) => {
      if (owner.get(roomId) !== unitId) return false;
      const neighbour = roomById.get(roomId);
      return neighbour != null && classOfRoom(neighbour) === "carpet";
    });
    if (!heldByNeighbour) area += half.halfSqm;
  }
  return area;
}

function measureRoom(room: Room, walls: readonly Wall[], users: ReadonlyMap<string, readonly string[]>): RoomMeasure {
  const width = Math.max(0, room.width);
  const height = Math.max(0, room.height);
  const externalBand = { south: 0, east: 0, north: 0, west: 0 };
  let externalSqm = 0;
  const partitionHalves: PartitionHalf[] = [];

  for (const { wall, side } of wallsOnRoom(room, walls)) {
    const length = wallLength(wall);
    if (length <= 0) continue;
    if (wall.kind === "external") {
      externalBand[side] += length * wall.thicknessM;
      externalSqm += length * wall.thicknessM;
      continue;
    }
    const others = (users.get(wall.id) ?? []).filter((roomId) => roomId !== room.id);
    partitionHalves.push({ wallId: wall.id, halfSqm: (length * wall.thicknessM) / 2, otherRoomIds: others });
  }

  const depth = (band: number, sideLength: number) => (sideLength > 0 ? band / 2 / sideLength : 0);
  const innerWidth = width - depth(externalBand.west, height) - depth(externalBand.east, height);
  const innerHeight = height - depth(externalBand.south, width) - depth(externalBand.north, width);

  return {
    carpetBaseSqm: Math.max(0, innerWidth) * Math.max(0, innerHeight),
    externalSqm,
    partitionHalves,
  };
}

function roomsUsingWall(rooms: readonly Room[], walls: readonly Wall[]): Map<string, string[]> {
  const users = new Map<string, string[]>();
  for (const room of rooms) {
    for (const { wall } of wallsOnRoom(room, walls)) {
      const list = users.get(wall.id);
      if (list) {
        if (!list.includes(room.id)) list.push(room.id);
      } else {
        users.set(wall.id, [room.id]);
      }
    }
  }
  return users;
}

function planArea(room: Room): number {
  return Math.max(0, room.width) * Math.max(0, room.height);
}

function wallLength(wall: Wall): number {
  return Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
}
