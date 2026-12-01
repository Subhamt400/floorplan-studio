/**
 * Editor state for one floor-plan project.
 *
 * Plot geometry, floor heights, and compliance stay in meters. `displayUnit`
 * is a view preference only; callers convert with `src/engine/geometry/units.ts`
 * before writing a plot. Compliance is not edited and is not part of undo
 * history. It is recomputed with `evaluatePlotCompliance` whenever the
 * document changes, including after undo and redo.
 */

import { temporal, type TemporalState } from "zundo";
import { create } from "zustand";
import {
  formatPlotSummary,
  jurisdictionLabel,
  loadProject,
  readOpenProjectId,
  rememberOpenProject,
  saveProject as writeSavedProject,
  type ProjectSnapshot,
} from "@/lib/projectStorage";
import { projectSignature } from "@/store/projectRecord";
import { clampOpening, DEFAULT_SWING } from "@/engine/geometry/openings";
import { rectanglePolygon, snapMeters, snapSize } from "@/engine/geometry/rooms";
import { resolveWalls, thicknessFor } from "@/engine/geometry/walls";
import { evaluatePlotCompliance } from "@/engine/rules/evaluator";
import type { BuildingUseGroup, PlotComplianceEvaluation } from "@/engine/rules/types";
import type { Floor, Opening, OpeningEdge, OpeningType, Plot, Room, SpaceCategory, SwingDirection, Unit, WallKind } from "@/types/floorplan";

/** Canvas tools. Pan moves the stage. Door and window place openings on a wall. */
export type EditorTool = "select" | "pan" | "door" | "window";

/**
 * Starter rooms, sizes in meters, already on the 0.25 m grid.
 * `addRoom` drops one onto the active floor inside the buildable envelope.
 */
export const ROOM_PRESETS = {
  "master-bedroom": { name: "Master Bedroom", width: 4, height: 4.5, color: "#dbeafe" },
  bedroom: { name: "Bedroom", width: 3.5, height: 4, color: "#e0e7ff" },
  living: { name: "Living Room", width: 4.5, height: 5, color: "#fef3c7" },
  kitchen: { name: "Kitchen", width: 2.5, height: 3.5, color: "#ffedd5" },
  bathroom: { name: "Bathroom", width: 2, height: 2.5, color: "#cffafe" },
  balcony: { name: "Balcony / Verandah", width: 3, height: 1.5, color: "#e0f2fe" },
  staircase: { name: "Staircase", width: 2.5, height: 3.5, color: "#e4e4e7" },
  shopfront: { name: "Shopfront", width: 4, height: 4, color: "#fce7f3" },
  parking: { name: "Car Parking", width: 2.5, height: 5, color: "#dcfce7" },
} as const;

export type RoomPreset = keyof typeof ROOM_PRESETS;

/** Fields written when an opening is created or edited. Lengths stay in meters. */
export interface OpeningDraft {
  roomId: string;
  edge: OpeningEdge;
  type: OpeningType;
  offsetMeters: number;
  widthMeters: number;
  swingDirection?: SwingDirection;
}

export interface OpeningUpdate {
  edge?: OpeningEdge;
  type?: OpeningType;
  offsetMeters?: number;
  widthMeters?: number;
  swingDirection?: SwingDirection;
}

/** Rectangle fields the canvas may change. Coordinates are meters. */
export interface RoomUpdate {
  name?: string;
  kind?: RoomPreset;
  color?: string;
  spaceCategory?: SpaceCategory;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

/** Length labels use ft or m. Katha is the area label for plot area. */
export type DisplayUnit = "ft" | "m" | "katha";

/**
 * What the plot wizard writes in one step.
 * `plot` is already in meters. Floors are replaced only when `floors` is passed.
 */
export interface PlotConfig {
  plot: Plot;
  buildingUse: BuildingUseGroup;
  floors?: Floor[];
  activeFloorId?: string;
}

/** Fields zundo records. View flags and compliance are left out on purpose. */
interface DocumentSnapshot {
  plot: Plot;
  buildingUse: BuildingUseGroup;
  floors: Floor[];
  activeFloorId: string;
  /** True when any unit in the project is offered for sale. */
  isProjectForSale: boolean;
  units: Unit[];
}

interface FloorplanState extends DocumentSnapshot {
  /** Stable id after the first save. Null until then. */
  projectId: string | null;
  projectName: string;
  /** True when the drawing differs from the last save. */
  isDirty: boolean;
  displayUnit: DisplayUnit;
  wizardCompleted: boolean;
  compliance: PlotComplianceEvaluation;
  selectedRoomId: string | null;
  selectedOpeningId: string | null;
  /** When true, room moves and sizes land on the 0.25 m grid. */
  snapToGrid: boolean;
  activeTool: EditorTool;
}

interface FloorplanActions {
  setPlotConfig: (config: PlotConfig) => void;
  setDisplayUnit: (unit: DisplayUnit) => void;
  completeWizard: () => void;
  resetWizard: () => void;
  addRoom: (preset: RoomPreset) => void;
  updateRoom: (id: string, partial: RoomUpdate) => void;
  deleteRoom: (id: string) => void;
  selectRoom: (id: string | null) => void;
  addOpening: (draft: OpeningDraft) => void;
  updateOpening: (id: string, partial: OpeningUpdate) => void;
  deleteOpening: (id: string) => void;
  selectOpening: (id: string | null) => void;
  setWallKind: (wallId: string, kind: WallKind) => void;
  setActiveFloor: (floorId: string) => void;
  setActiveTool: (tool: EditorTool) => void;
  toggleSnap: () => void;
  toggleProjectForSale: () => void;
  addUnit: (name: string, floorId: string) => string | null;
  renameUnit: (id: string, name: string) => void;
  deleteUnit: (id: string) => void;
  assignRoomToUnit: (roomId: string, unitId: string | null) => void;
  setProjectName: (name: string) => void;
  /** Writes the active project and clears the unsaved flag. Returns false if storage rejects the write. */
  saveProject: () => boolean;
  /** Replaces the open drawing with a library plan. */
  openSavedProject: (id: string) => boolean;
  /** Keeps the open drawing in step after a library rename. */
  applyLibraryRename: (id: string) => void;
  /** Drops the id when the open plan is deleted from the library. */
  applyLibraryDelete: (id: string) => void;
}

export type FloorplanStore = FloorplanState & FloorplanActions;

function createInitialPlot(): Plot {
  return {
    id: "plot",
    name: "",
    boundary: [],
    frontEdgeIndex: 0,
    areaSqM: 0,
    abuttingRoadWidthM: 0,
    jurisdictionId: "kmc",
  };
}

function createInitialDocument(): DocumentSnapshot {
  return {
    plot: createInitialPlot(),
    buildingUse: "residential",
    floors: [],
    activeFloorId: "",
    isProjectForSale: false,
    units: [],
  };
}

function complianceFor(document: DocumentSnapshot): PlotComplianceEvaluation {
  return evaluatePlotCompliance(document.plot, document.buildingUse, document.floors);
}

function resolveFloors(config: PlotConfig, current: DocumentSnapshot): Pick<DocumentSnapshot, "floors" | "activeFloorId"> {
  const floors = config.floors ?? current.floors;
  let activeFloorId = config.activeFloorId ?? current.activeFloorId;
  if (config.floors && config.activeFloorId === undefined) {
    activeFloorId = floors[0]?.id ?? "";
  }
  if (floors.length === 0) {
    return { floors, activeFloorId: "" };
  }
  if (!floors.some((floor) => floor.id === activeFloorId)) {
    return { floors, activeFloorId: floors[0].id };
  }
  return { floors, activeFloorId };
}

const initialDocument = createInitialDocument();

/** Document signature at the last successful save, or the empty project before any edit. */
let savedSignature = projectSignature(initialDocument);

export const useFloorplanStore = create<FloorplanStore>()(
  temporal(
    (set, get) => ({
      ...initialDocument,
      projectId: null,
      projectName: "Untitled",
      isDirty: false,
      displayUnit: "m",
      wizardCompleted: false,
      compliance: complianceFor(initialDocument),
      selectedRoomId: null,
      selectedOpeningId: null,
      snapToGrid: true,
      activeTool: "select",

      setPlotConfig: (config) => {
        const current = get();
        set({
          plot: config.plot,
          buildingUse: config.buildingUse,
          ...resolveFloors(config, current),
          units: config.floors ? [] : current.units.filter((unit) => (config.floors ?? current.floors).some((floor) => floor.id === unit.floorId)),
          selectedRoomId: null,
          selectedOpeningId: null,
        });
      },

      setDisplayUnit: (displayUnit) => {
        set({ displayUnit });
      },

      completeWizard: () => {
        set({ wizardCompleted: true });
      },

      resetWizard: () => {
        const document = createInitialDocument();
        savedSignature = projectSignature(document);
        set({
          ...document,
          projectId: null,
          projectName: "Untitled",
          isDirty: false,
          wizardCompleted: false,
          selectedRoomId: null,
          selectedOpeningId: null,
          activeTool: "select",
        });
        useFloorplanStore.temporal.getState().clear();
      },

      setProjectName: (projectName) => {
        set({ projectName });
      },

      saveProject: () => {
        const state = get();
        const projectId = state.projectId ?? `project-${crypto.randomUUID()}`;
        const projectName = state.projectName.trim() || "Untitled";
        const snapshot = snapshotFrom(state);
        try {
          writeSavedProject({
            id: projectId,
            name: projectName,
            updatedAt: new Date().toISOString(),
            jurisdiction: jurisdictionLabel(state.plot.jurisdictionId),
            plotSummary: formatPlotSummary(state.plot),
            snapshot,
          });
        } catch {
          return false;
        }
        savedSignature = projectSignature({ ...snapshot, projectName });
        set({ projectId, projectName, isDirty: false });
        return true;
      },

      openSavedProject: (id) => {
        const saved = loadProject(id);
        if (!saved) return false;
        const snapshot = saved.snapshot;
        savedSignature = projectSignature({ ...snapshot, projectName: saved.name });
        rememberOpenProject(saved.id);
        set({
          ...snapshot,
          projectId: saved.id,
          projectName: saved.name,
          isDirty: false,
          wizardCompleted: true,
          compliance: complianceFor(snapshot),
          selectedRoomId: null,
          selectedOpeningId: null,
          activeTool: "select",
        });
        useFloorplanStore.temporal.getState().clear();
        return true;
      },

      applyLibraryRename: (id) => {
        const saved = loadProject(id);
        const state = get();
        if (!saved || state.projectId !== id) return;
        savedSignature = projectSignature({ ...saved.snapshot, projectName: saved.name });
        set({ projectName: saved.name });
      },

      applyLibraryDelete: (id) => {
        if (get().projectId !== id) return;
        savedSignature = "deleted";
        set({ projectId: null, isDirty: true });
      },

      addRoom: (preset) => {
        const state = get();
        const floor = state.floors.find((item) => item.id === state.activeFloorId);
        if (!floor) {
          return;
        }
        const spec = ROOM_PRESETS[preset];
        const room = createRoom(preset, spec, floor.rooms, state.compliance.buildableEnvelope, state.snapToGrid);
        set({
          floors: replaceFloor(state.floors, floor.id, withResolvedWalls(floor, [...floor.rooms, room])),
          selectedRoomId: room.id,
        });
      },

      updateRoom: (id, partial) => {
        const state = get();
        const located = findRoom(state.floors, id);
        if (!located) {
          return;
        }
        const next = applyRoomUpdate(located.room, partial, state.snapToGrid);
        const rooms = located.floor.rooms.map((room) => (room.id === id ? next : room));
        set({
          floors: replaceFloor(state.floors, located.floor.id, {
            ...withResolvedWalls(located.floor, rooms),
            openings: located.floor.openings.map((opening) => (opening.roomId === id ? clampOpening(next, opening) : opening)),
          }),
        });
      },

      deleteRoom: (id) => {
        const state = get();
        const located = findRoom(state.floors, id);
        if (!located) {
          return;
        }
        const rooms = located.floor.rooms.filter((room) => room.id !== id);
        set({
          floors: replaceFloor(state.floors, located.floor.id, {
            ...withResolvedWalls(located.floor, rooms),
            openings: located.floor.openings.filter((opening) => opening.roomId !== id),
          }),
          selectedRoomId: state.selectedRoomId === id ? null : state.selectedRoomId,
          selectedOpeningId: located.floor.openings.some((opening) => opening.id === state.selectedOpeningId && opening.roomId === id)
            ? null
            : state.selectedOpeningId,
        });
      },

      selectRoom: (selectedRoomId) => {
        set({ selectedRoomId, selectedOpeningId: null });
      },

      addOpening: (draft) => {
        const state = get();
        const located = findRoom(state.floors, draft.roomId);
        if (!located || located.floor.id !== state.activeFloorId) return;
        const opening = clampOpening(located.room, {
          id: `opening-${crypto.randomUUID()}`,
          roomId: draft.roomId,
          edge: draft.edge,
          type: draft.type,
          offsetMeters: draft.offsetMeters,
          widthMeters: draft.widthMeters,
          swingDirection: draft.type === "door" ? (draft.swingDirection ?? DEFAULT_SWING) : undefined,
        });
        set({
          floors: replaceFloor(state.floors, located.floor.id, {
            openings: [...located.floor.openings, opening],
          }),
          selectedOpeningId: opening.id,
          selectedRoomId: null,
        });
      },

      updateOpening: (id, partial) => {
        const state = get();
        const located = findOpening(state.floors, id);
        if (!located) return;
        const next = clampOpening(located.room, {
          ...located.opening,
          ...partial,
          swingDirection: (partial.type ?? located.opening.type) === "window" ? undefined : (partial.swingDirection ?? located.opening.swingDirection ?? DEFAULT_SWING),
        });
        if (state.snapToGrid && partial.offsetMeters !== undefined) {
          next.offsetMeters = clampOpening(located.room, { ...next, offsetMeters: snapMeters(next.offsetMeters, true) }).offsetMeters;
        }
        set({
          floors: replaceFloor(state.floors, located.floor.id, {
            openings: located.floor.openings.map((opening) => (opening.id === id ? next : opening)),
          }),
        });
      },

      deleteOpening: (id) => {
        const state = get();
        const located = findOpening(state.floors, id);
        if (!located) return;
        set({
          floors: replaceFloor(state.floors, located.floor.id, {
            openings: located.floor.openings.filter((opening) => opening.id !== id),
          }),
          selectedOpeningId: state.selectedOpeningId === id ? null : state.selectedOpeningId,
        });
      },

      selectOpening: (selectedOpeningId) => {
        set({ selectedOpeningId, selectedRoomId: selectedOpeningId ? null : get().selectedRoomId });
      },

      setWallKind: (wallId, kind) => {
        const state = get();
        for (const floor of state.floors) {
          const walls = resolveWalls(floor.rooms, floor.walls);
          if (!walls.some((wall) => wall.id === wallId)) continue;
          set({
            floors: replaceFloor(state.floors, floor.id, {
              walls: walls.map((wall) =>
                wall.id === wallId ? { ...wall, kind, thicknessM: thicknessFor(kind), manual: true } : wall,
              ),
            }),
          });
          return;
        }
      },

      setActiveFloor: (floorId) => {
        const state = get();
        if (!state.floors.some((floor) => floor.id === floorId)) {
          return;
        }
        const floor = state.floors.find((item) => item.id === floorId);
        const selectionStillVisible = floor?.rooms.some((room) => room.id === state.selectedRoomId) ?? false;
        const openingStillVisible = floor?.openings.some((opening) => opening.id === state.selectedOpeningId) ?? false;
        set({
          activeFloorId: floorId,
          selectedRoomId: selectionStillVisible ? state.selectedRoomId : null,
          selectedOpeningId: openingStillVisible ? state.selectedOpeningId : null,
        });
      },

      setActiveTool: (activeTool) => {
        set({ activeTool });
      },

      toggleSnap: () => {
        set({ snapToGrid: !get().snapToGrid });
      },

      toggleProjectForSale: () => {
        set({ isProjectForSale: !get().isProjectForSale });
      },

      addUnit: (name, floorId) => {
        const trimmed = name.trim();
        const state = get();
        if (!trimmed || !state.floors.some((floor) => floor.id === floorId)) return null;
        const unit: Unit = { id: `unit-${crypto.randomUUID()}`, name: trimmed, floorId };
        set({ units: [...state.units, unit] });
        return unit.id;
      },

      renameUnit: (id, name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const state = get();
        if (!state.units.some((unit) => unit.id === id)) return;
        set({ units: state.units.map((unit) => (unit.id === id ? { ...unit, name: trimmed } : unit)) });
      },

      deleteUnit: (id) => {
        const state = get();
        if (!state.units.some((unit) => unit.id === id)) return;
        const assigned = state.floors.some((floor) => floor.rooms.some((room) => room.unitId === id));
        set({
          units: state.units.filter((unit) => unit.id !== id),
          floors: assigned
            ? state.floors.map((floor) => ({
                ...floor,
                rooms: floor.rooms.map((room) => (room.unitId === id ? { ...room, unitId: null } : room)),
              }))
            : state.floors,
        });
      },

      assignRoomToUnit: (roomId, unitId) => {
        const state = get();
        const located = findRoom(state.floors, roomId);
        if (!located || located.room.spaceCategory === "common") return;
        if (unitId !== null) {
          const unit = state.units.find((item) => item.id === unitId);
          if (!unit || unit.floorId !== located.floor.id) return;
        }
        if (located.room.unitId === unitId) return;
        set({
          floors: replaceFloor(state.floors, located.floor.id, {
            rooms: located.floor.rooms.map((room) => (room.id === roomId ? { ...room, unitId } : room)),
          }),
        });
      },
    }),
    {
      partialize: (state): DocumentSnapshot => ({
        plot: state.plot,
        buildingUse: state.buildingUse,
        floors: state.floors,
        activeFloorId: state.activeFloorId,
        isProjectForSale: state.isProjectForSale,
        units: state.units,
      }),
      equality: (past, current) =>
        past.plot === current.plot &&
        past.buildingUse === current.buildingUse &&
        past.floors === current.floors &&
        past.activeFloorId === current.activeFloorId &&
        past.isProjectForSale === current.isProjectForSale &&
        past.units === current.units,
      limit: 100,
    },
  ),
);

useFloorplanStore.subscribe((state) => {
  const dirty = projectSignature(state) !== savedSignature;
  if (state.isDirty !== dirty) {
    useFloorplanStore.setState({ isDirty: dirty });
  }
});

useFloorplanStore.subscribe((state, previous) => {
  if (state.floors !== previous.floors || state.activeFloorId !== previous.activeFloorId) {
    const floor = state.floors.find((item) => item.id === state.activeFloorId);
    const openingExists = floor?.openings.some((opening) => opening.id === state.selectedOpeningId) ?? false;
    if (state.selectedOpeningId && !openingExists) {
      useFloorplanStore.setState({ selectedOpeningId: null });
    }
    const selectionExists = floor?.rooms.some((room) => room.id === state.selectedRoomId) ?? false;
    if (state.selectedRoomId && !selectionExists) {
      useFloorplanStore.setState({ selectedRoomId: null });
    }
  }
  if (
    state.plot === previous.plot &&
    state.buildingUse === previous.buildingUse &&
    state.floors === previous.floors
  ) {
    return;
  }
  useFloorplanStore.setState({
    compliance: complianceFor(state),
  });
});

function replaceFloor(floors: Floor[], floorId: string, patch: Partial<Floor>): Floor[] {
  return floors.map((floor) => (floor.id === floorId ? { ...floor, ...patch } : floor));
}

function withResolvedWalls(floor: Floor, rooms: Room[]): Partial<Floor> {
  return { rooms, walls: resolveWalls(rooms, floor.walls) };
}

function findRoom(floors: readonly Floor[], roomId: string): { floor: Floor; room: Room } | null {
  for (const floor of floors) {
    const room = floor.rooms.find((item) => item.id === roomId);
    if (room) {
      return { floor, room };
    }
  }
  return null;
}

function findOpening(floors: readonly Floor[], openingId: string): { floor: Floor; room: Room; opening: Opening } | null {
  for (const floor of floors) {
    const opening = floor.openings.find((item) => item.id === openingId);
    if (!opening) continue;
    const room = floor.rooms.find((item) => item.id === opening.roomId);
    if (room) return { floor, room, opening };
  }
  return null;
}

function createRoom(
  kind: RoomPreset,
  spec: (typeof ROOM_PRESETS)[RoomPreset],
  existing: readonly Room[],
  envelope: PlotComplianceEvaluation["buildableEnvelope"],
  snap: boolean,
): Room {
  const size = { width: snapSize(spec.width, snap), height: snapSize(spec.height, snap) };
  const spot = findOpenSpot(existing, size.width, size.height, envelope, snap);
  return roomFromRect(kind, spec.name, spec.color, spot.x, spot.y, size.width, size.height);
}

function roomFromRect(kind: string, name: string, color: string, x: number, y: number, width: number, height: number): Room {
  const spaceCategory = categoryForKind(kind);
  return {
    id: `room-${crypto.randomUUID()}`,
    name,
    kind,
    color,
    spaceCategory,
    unitId: null,
    x,
    y,
    width,
    height,
    polygon: rectanglePolygon(x, y, width, height),
  };
}

function categoryForKind(kind: string): SpaceCategory {
  if (kind === "staircase" || kind === "parking") return "common";
  if (kind === "balcony") return "balcony";
  return "habitable";
}

function applyRoomUpdate(room: Room, partial: RoomUpdate, snap: boolean): Room {
  const x = partial.x === undefined ? room.x : snapMeters(partial.x, snap);
  const y = partial.y === undefined ? room.y : snapMeters(partial.y, snap);
  const width = partial.width === undefined ? room.width : snapSize(partial.width, snap);
  const height = partial.height === undefined ? room.height : snapSize(partial.height, snap);
  const kind = partial.kind ?? room.kind;
  const spaceCategory = partial.spaceCategory ?? (partial.kind ? categoryForKind(partial.kind) : room.spaceCategory);
  return {
    ...room,
    name: partial.name ?? room.name,
    kind,
    color: partial.color ?? room.color,
    spaceCategory,
    unitId: spaceCategory === "common" ? null : room.unitId,
    x,
    y,
    width,
    height,
    polygon: rectanglePolygon(x, y, width, height),
  };
}

function findOpenSpot(
  existing: readonly Room[],
  width: number,
  height: number,
  envelope: PlotComplianceEvaluation["buildableEnvelope"],
  snap: boolean,
): { x: number; y: number } {
  const originX = envelope.width > 0 ? envelope.x : 0;
  const originY = envelope.height > 0 ? envelope.y : 0;
  for (let index = 0; index < 48; index += 1) {
    const x = snapMeters(originX + (index % 8) * 0.25, snap);
    const y = snapMeters(originY + Math.floor(index / 8) * 0.25, snap);
    const blocked = existing.some((room) => overlaps(room, x, y, width, height));
    if (!blocked) {
      return { x, y };
    }
  }
  return { x: snapMeters(originX, snap), y: snapMeters(originY, snap) };
}

function overlaps(room: Room, x: number, y: number, width: number, height: number): boolean {
  return x < room.x + room.width && x + width > room.x && y < room.y + room.height && y + height > room.y;
}

let activeProjectHydrated = false;

/** Loads the last saved project on the client. Safe to call more than once. */
export function hydrateActiveProject(): void {
  if (activeProjectHydrated || typeof window === "undefined") return;
  activeProjectHydrated = true;
  const openId = readOpenProjectId();
  const saved = openId ? loadProject(openId) : null;
  if (!saved) return;
  savedSignature = projectSignature({ ...saved.snapshot, projectName: saved.name });
  useFloorplanStore.setState({
    ...saved.snapshot,
    projectId: saved.id,
    projectName: saved.name,
    isDirty: false,
    wizardCompleted: true,
    compliance: complianceFor(saved.snapshot),
    selectedRoomId: null,
    selectedOpeningId: null,
  });
  useFloorplanStore.temporal.getState().clear();
}

function snapshotFrom(state: FloorplanStore): ProjectSnapshot {
  return {
    plot: state.plot,
    buildingUse: state.buildingUse,
    floors: state.floors,
    activeFloorId: state.activeFloorId,
    isProjectForSale: state.isProjectForSale,
    units: state.units,
    displayUnit: state.displayUnit,
  };
}

export type FloorplanHistory = TemporalState<DocumentSnapshot>;
