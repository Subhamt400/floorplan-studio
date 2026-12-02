"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AppWindow,
  Box,
  DoorOpen,
  FileDown,
  Fullscreen,
  Hand,
  Magnet,
  MousePointer2,
  ArrowLeft,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useStore } from "zustand";
import { FloorplanCanvasHost } from "@/components/canvas/FloorplanCanvasHost";
import { Floorplan3DViewerHost } from "@/components/canvas3d/Floorplan3DViewerHost";
import { requestCanvasCommand } from "@/components/canvas/canvasCommands";
import { SavedProjectsDialog } from "@/components/projects/SavedProjectsDialog";
import { ReraHudBadge } from "@/components/rera/ReraDashboardModal";
import { requestStudioLeave } from "@/components/studio/StudioLeaveGuard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatLength, facingFromEdge, measurePlot, toMeters } from "@/components/wizard/draft";
import { checkFloorCompliance } from "@/engine/geometry/complianceCheck";
import { edgeFrame } from "@/engine/geometry/openings";
import { convertLength, type LengthUnit } from "@/engine/geometry/units";
import { resolveWalls, wallsOnRoom, type RoomSide } from "@/engine/geometry/walls";
import { cn } from "@/lib/utils";
import { ROOM_PRESETS, useFloorplanStore, type DisplayUnit, type OpeningUpdate, type RoomPreset } from "@/store/useFloorplanStore";
import type { Opening, OpeningEdge, Room, SpaceCategory, SwingDirection } from "@/types/floorplan";

const PRESET_ORDER = Object.keys(ROOM_PRESETS) as RoomPreset[];

const TYPE_ITEMS = Object.fromEntries(PRESET_ORDER.map((key) => [key, ROOM_PRESETS[key].name]));

const CATEGORY_ITEMS: Record<SpaceCategory, string> = {
  habitable: "Habitable",
  balcony: "Exclusive Balcony",
  terrace: "Exclusive Terrace",
  common: "Common Area",
};

const CATEGORY_ORDER: SpaceCategory[] = ["habitable", "balcony", "terrace", "common"];

const UNASSIGNED_UNIT = "unassigned";

const SIDE_LABEL: Record<RoomSide, string> = {
  south: "South",
  east: "East",
  north: "North",
  west: "West",
};

const SIDE_ORDER: RoomSide[] = ["south", "east", "north", "west"];

const EDGE_LABEL: Record<OpeningEdge, string> = {
  bottom: "South wall",
  right: "East wall",
  top: "North wall",
  left: "West wall",
};

const SWINGS: { id: SwingDirection; label: string }[] = [
  { id: "inward-left", label: "In · left" },
  { id: "inward-right", label: "In · right" },
  { id: "outward-left", label: "Out · left" },
  { id: "outward-right", label: "Out · right" },
];

const JURISDICTION_LABEL: Record<string, string> = {
  kmc: "KMC",
  hmc: "HMC",
  "wb-municipal-2007": "WB Municipality",
};

const USE_LABEL: Record<string, string> = {
  residential: "Residential",
  commercial: "Commercial",
  educational: "Educational",
  institutional: "Institutional",
  assembly: "Assembly",
  business: "Business",
  mercantile: "Mercantile",
  industrial: "Industrial",
  storage: "Storage",
  hazardous: "Hazardous",
  mixed: "Mixed-use",
};

export function StudioWorkspace() {
  const plot = useFloorplanStore((state) => state.plot);
  const buildingUse = useFloorplanStore((state) => state.buildingUse);
  const floors = useFloorplanStore((state) => state.floors);
  const activeFloorId = useFloorplanStore((state) => state.activeFloorId);
  const compliance = useFloorplanStore((state) => state.compliance);
  const displayUnit = useFloorplanStore((state) => state.displayUnit);
  const projectName = useFloorplanStore((state) => state.projectName);
  const isDirty = useFloorplanStore((state) => state.isDirty);
  const setProjectName = useFloorplanStore((state) => state.setProjectName);
  const saveProject = useFloorplanStore((state) => state.saveProject);
  const selectedRoomId = useFloorplanStore((state) => state.selectedRoomId);
  const selectedOpeningId = useFloorplanStore((state) => state.selectedOpeningId);
  const activeTool = useFloorplanStore((state) => state.activeTool);
  const snapToGrid = useFloorplanStore((state) => state.snapToGrid);
  const setDisplayUnit = useFloorplanStore((state) => state.setDisplayUnit);
  const setActiveFloor = useFloorplanStore((state) => state.setActiveFloor);
  const setActiveTool = useFloorplanStore((state) => state.setActiveTool);
  const toggleSnap = useFloorplanStore((state) => state.toggleSnap);
  const addRoom = useFloorplanStore((state) => state.addRoom);
  const deleteRoom = useFloorplanStore((state) => state.deleteRoom);
  const updateOpening = useFloorplanStore((state) => state.updateOpening);
  const deleteOpening = useFloorplanStore((state) => state.deleteOpening);

  const canUndo = useStore(useFloorplanStore.temporal, (state) => state.pastStates.length > 0);
  const canRedo = useStore(useFloorplanStore.temporal, (state) => state.futureStates.length > 0);

  const activeFloor = floors.find((floor) => floor.id === activeFloorId) ?? null;
  const rooms = activeFloor?.rooms ?? [];
  const selected = rooms.find((room) => room.id === selectedRoomId) ?? null;
  const selectedOpening = activeFloor?.openings.find((opening) => opening.id === selectedOpeningId) ?? null;
  const openingRoom = selectedOpening ? (rooms.find((room) => room.id === selectedOpening.roomId) ?? null) : null;

  const roomCheck = useMemo(
    () => checkFloorCompliance(rooms, floors, plot.areaSqM, compliance.buildableEnvelope),
    [rooms, floors, plot.areaSqM, compliance.buildableEnvelope],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const meta = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (meta && key === "z" && !event.shiftKey) {
        event.preventDefault();
        blurField();
        useFloorplanStore.temporal.getState().undo();
        return;
      }
      if (meta && (key === "y" || (key === "z" && event.shiftKey))) {
        event.preventDefault();
        blurField();
        useFloorplanStore.temporal.getState().redo();
        return;
      }
      if (meta && key === "s") {
        event.preventDefault();
        useFloorplanStore.getState().saveProject();
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        const state = useFloorplanStore.getState();
        if (state.selectedOpeningId) {
          event.preventDefault();
          state.deleteOpening(state.selectedOpeningId);
          return;
        }
        if (!state.selectedRoomId) return;
        event.preventDefault();
        state.deleteRoom(state.selectedRoomId);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const lengthUnit: LengthUnit = displayUnit === "ft" ? "ft" : "m";
  const measured = measurePlot(plot);
  const sizeLabel =
    measured == null
      ? "Plot size not set"
      : `${formatLength(convertLength(measured.widthM, "m", lengthUnit))} × ${formatLength(convertLength(measured.depthM, "m", lengthUnit))} ${lengthUnit}`;

  const [exporting, setExporting] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");

  async function onExportBlueprint() {
    if (!activeFloor || exporting) return;
    setExporting(true);
    try {
      const { exportBlueprintPdf } = await import("@/engine/export/blueprintPdf");
      await exportBlueprintPdf({
        projectName,
        floorName: activeFloor.name,
        jurisdiction: JURISDICTION_LABEL[plot.jurisdictionId] ?? plot.jurisdictionId,
        buildingUse: USE_LABEL[buildingUse] ?? buildingUse,
        roadFacing: facingFromEdge(plot.frontEdgeIndex),
        plotAreaSqM: plot.areaSqM,
        setbacks: compliance.setbacks,
        usedGroundCoveragePct: roomCheck.usedGroundCoveragePct,
        maxGroundCoveragePct: compliance.maxGroundCoveragePct,
        usedFar: roomCheck.usedFar,
        maxFar: compliance.maxFar,
        warnings: compliance.warnings,
        setbackBreaches: roomCheck.breachingRoomIds.length,
        rooms: activeFloor.rooms.map((room) => ({ name: room.name, widthM: room.width, heightM: room.height })),
      });
    } finally {
      setExporting(false);
    }
  }

  const breaches = roomCheck.breachingRoomIds.length;
  const coverageOver = roomCheck.usedGroundCoveragePct > compliance.maxGroundCoveragePct + 0.05;
  const farOver = roomCheck.usedFar > compliance.maxFar + 0.001;

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex flex-col gap-2 border-b border-border px-3 py-2 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-center lg:gap-3 lg:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight">WB FloorPlan Studio</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {JURISDICTION_LABEL[plot.jurisdictionId] ?? plot.jurisdictionId}
              {" · "}
              {sizeLabel}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={requestStudioLeave}>
            <ArrowLeft />
            Edit Plot
          </Button>
          <div role="tablist" aria-label="Floors" className="flex items-center rounded-lg bg-muted p-0.5">
            {floors.map((floor) => {
              const selectedFloor = floor.id === activeFloorId;
              return (
                <button
                  key={floor.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedFloor}
                  className={cn(
                    "h-7 rounded-md px-2.5 text-xs font-medium",
                    selectedFloor ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => setActiveFloor(floor.id)}
                >
                  {floor.level === 0 ? "G" : `G+${floor.level}`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <CompliancePill
            label="Setbacks"
            value={breaches === 0 ? "Clear" : `${breaches} ${breaches === 1 ? "Breach" : "Breaches"}`}
            tone={breaches === 0 ? "ok" : "bad"}
          />
          <CompliancePill
            label="Coverage"
            value={`${formatPercent(roomCheck.usedGroundCoveragePct)} / ${formatPercent(compliance.maxGroundCoveragePct)}`}
            tone={coverageOver ? "bad" : "neutral"}
          />
          <CompliancePill
            label="FAR"
            value={`${formatRatio(roomCheck.usedFar)} / ${formatRatio(compliance.maxFar)}`}
            tone={farOver ? "bad" : "neutral"}
          />
          <ReraHudBadge />
          <Button type="button" variant="outline" size="sm" disabled={exporting || !activeFloor} onClick={() => void onExportBlueprint()}>
            <FileDown />
            Export Blueprint PDF
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <Input
            aria-label="Project name"
            value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
            className="h-7 w-36 sm:w-44"
          />
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className={cn("size-1.5 rounded-full", isDirty ? "bg-amber-500" : "bg-emerald-500")} />
            {isDirty ? "Unsaved changes" : "Saved"}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => saveProject()}>
            Save Project
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setProjectsOpen(true)}>
            Projects
          </Button>
          <div className="flex rounded-lg bg-muted p-0.5" role="group" aria-label="View mode">
            <button
              type="button"
              onClick={() => setViewMode("2d")}
              className={`h-7 rounded-md px-3 text-xs font-medium transition-colors ${
                viewMode === "2d"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="2D Plan"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="3" y="3" width="18" height="18" rx="2" strokeWidth="1.5" />
                <path d="M9 3v18M15 3v18M3 9h18M3 15h18" strokeWidth="1" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("3d")}
              className={`h-7 rounded-md px-3 text-xs font-medium transition-colors ${
                viewMode === "3d"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="3D View"
            >
              <Box className="size-4" />
            </button>
          </div>
          <div className="flex rounded-lg bg-muted p-0.5" role="group" aria-label="Display unit">
            <UnitButton pressed={displayUnit === "ft"} onClick={() => setDisplayUnit("ft")}>
              ft
            </UnitButton>
            <UnitButton pressed={displayUnit === "m"} onClick={() => setDisplayUnit("m")}>
              m
            </UnitButton>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => useFloorplanStore.temporal.getState().undo()}>
            <Undo2 />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={() => useFloorplanStore.temporal.getState().redo()}>
            <Redo2 />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {viewMode === "2d" && (
          <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-background p-2 md:w-56 md:flex-col md:overflow-x-hidden md:overflow-y-auto md:border-r md:border-b-0 md:p-3">
            <p className="hidden px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase md:block">Rooms</p>
            {PRESET_ORDER.map((preset) => (
              <button
                key={preset}
                type="button"
                className="flex shrink-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted md:w-full"
                onClick={() => addRoom(preset)}
              >
                <span className="size-3 shrink-0 rounded-sm border border-black/10" style={{ background: ROOM_PRESETS[preset].color }} />
                <span className="min-w-0 flex-1 truncate">{ROOM_PRESETS[preset].name}</span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {formatPair(ROOM_PRESETS[preset].width, ROOM_PRESETS[preset].height, displayUnit)}
                </span>
              </button>
            ))}
          </aside>
        )}

        <div className="relative min-h-0 min-w-0 flex-1">
          {viewMode === "3d" ? (
            <Floorplan3DViewerHost key="3d-viewer" />
          ) : (
            <div key="2d-viewer">
              <FloorplanCanvasHost />
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-3">
                <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-border bg-background/95 p-1 shadow-lg backdrop-blur-sm">
                  <DockButton label="Select" pressed={activeTool === "select"} onClick={() => setActiveTool("select")}>
                    <MousePointer2 />
                  </DockButton>
                  <DockButton label="Pan" pressed={activeTool === "pan"} onClick={() => setActiveTool("pan")}>
                    <Hand />
                  </DockButton>
                  <DockButton label="Door" pressed={activeTool === "door"} onClick={() => setActiveTool("door")}>
                    <DoorOpen />
                  </DockButton>
                  <DockButton label="Window" pressed={activeTool === "window"} onClick={() => setActiveTool("window")}>
                    <AppWindow />
                  </DockButton>
                  <span className="mx-1 h-4 w-px bg-border" />
                  <DockButton label="Zoom in" onClick={() => requestCanvasCommand("zoom-in")}>
                    <ZoomIn />
                  </DockButton>
                  <DockButton label="Zoom out" onClick={() => requestCanvasCommand("zoom-out")}>
                    <ZoomOut />
                  </DockButton>
                  <DockButton label="Fit to screen" onClick={() => requestCanvasCommand("fit")}>
                    <Fullscreen />
                  </DockButton>
                  <span className="mx-1 h-4 w-px bg-border" />
                  <DockButton label="Snap to 0.25 m grid" pressed={snapToGrid} onClick={toggleSnap}>
                    <Magnet />
                  </DockButton>
                </div>
              </div>
            </div>
          )}
        </div>

        {selectedOpening && openingRoom ? (
          <OpeningInspector
            opening={selectedOpening}
            room={openingRoom}
            unit={displayUnit}
            snapToGrid={snapToGrid}
            onChange={(partial) => updateOpening(selectedOpening.id, partial)}
            onDelete={() => deleteOpening(selectedOpening.id)}
          />
        ) : selected ? (
          <RoomInspector room={selected} unit={displayUnit} onDelete={() => deleteRoom(selected.id)} />
        ) : null}
      </div>
      <SavedProjectsDialog open={projectsOpen} onClose={() => setProjectsOpen(false)} />
    </div>
  );
}

function RoomInspector({ room, unit, onDelete }: { room: Room; unit: DisplayUnit; onDelete: () => void }) {
  const updateRoom = useFloorplanStore((state) => state.updateRoom);
  const setWallKind = useFloorplanStore((state) => state.setWallKind);
  const floors = useFloorplanStore((state) => state.floors);
  const lengthUnit: LengthUnit = unit === "ft" ? "ft" : "m";
  const preset = isPreset(room.kind) ? room.kind : "living";
  const floor = floors.find((item) => item.rooms.some((candidate) => candidate.id === room.id));
  const edges = floor ? wallsOnRoom(room, resolveWalls(floor.rooms, floor.walls)) : [];
  const ordered = [...edges].sort((a, b) => SIDE_ORDER.indexOf(a.side) - SIDE_ORDER.indexOf(b.side) || a.wall.start.x - b.wall.start.x || a.wall.start.y - b.wall.start.y);

  return (
    <aside className="flex max-h-[46vh] w-full shrink-0 flex-col gap-4 overflow-y-auto border-t border-border bg-background p-4 md:max-h-none md:w-72 md:border-t-0 md:border-l">
      <div>
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Inspector</p>
        <p className="text-sm font-semibold tracking-tight">Room</p>
      </div>
      <NameField
        key={`${room.id}-name`}
        value={room.name}
        onCommit={(name) => {
          if (name !== room.name) updateRoom(room.id, { name });
        }}
      />
      <label className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">Type</span>
        <Select
          items={TYPE_ITEMS}
          value={preset}
          onValueChange={(value) => {
            if (!value || !isPreset(value) || value === room.kind) return;
            const next = ROOM_PRESETS[value];
            const previousName = isPreset(room.kind) ? ROOM_PRESETS[room.kind].name : "";
            updateRoom(room.id, {
              kind: value,
              color: next.color,
              name: room.name === previousName ? next.name : room.name,
            });
          }}
        >
          <SelectTrigger className="w-full">
            <span className="size-3 rounded-sm border border-black/10" style={{ background: room.color }} />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRESET_ORDER.map((key) => (
              <SelectItem key={key} value={key}>
                <span className="size-3 rounded-sm border border-black/10" style={{ background: ROOM_PRESETS[key].color }} />
                {ROOM_PRESETS[key].name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <LengthField
          key={`${room.id}-w-${lengthUnit}`}
          label="Width"
          meters={room.width}
          unit={lengthUnit}
          onCommit={(width) => updateRoom(room.id, { width })}
        />
        <LengthField
          key={`${room.id}-d-${lengthUnit}`}
          label="Depth"
          meters={room.height}
          unit={lengthUnit}
          onCommit={(height) => updateRoom(room.id, { height })}
        />
      </div>
      <label className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">Space category</span>
        <Select
          items={CATEGORY_ITEMS}
          value={room.spaceCategory}
          onValueChange={(value) => {
            if (!value || !isSpaceCategory(value) || value === room.spaceCategory) return;
            updateRoom(room.id, { spaceCategory: value });
          }}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CATEGORY_ORDER.map((category) => (
              <SelectItem key={category} value={category}>
                {CATEGORY_ITEMS[category]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      {floor ? <UnitField key={room.id} room={room} floorId={floor.id} /> : null}
      <div className="grid gap-2">
        <p className="text-xs text-muted-foreground">Walls</p>
        {ordered.map((edge) => {
          const sameSide = ordered.filter((item) => item.side === edge.side);
          const sideIndex = sameSide.findIndex((item) => item.wall.id === edge.wall.id);
          const label = sameSide.length > 1 ? `${SIDE_LABEL[edge.side]} ${sideIndex + 1}` : SIDE_LABEL[edge.side];
          return (
            <div key={edge.wall.id} className="flex items-center justify-between gap-2">
              <span className="text-xs">{label}</span>
              <div className="flex rounded-lg bg-muted p-0.5" role="group" aria-label={`${label} wall type`}>
                <WallKindButton
                  pressed={edge.wall.kind === "external"}
                  onClick={() => setWallKind(edge.wall.id, "external")}
                >
                  External
                </WallKindButton>
                <WallKindButton
                  pressed={edge.wall.kind === "internal_partition"}
                  onClick={() => setWallKind(edge.wall.id, "internal_partition")}
                >
                  Partition
                </WallKindButton>
              </div>
            </div>
          );
        })}
      </div>
      <Button type="button" variant="destructive" className="mt-auto" onClick={onDelete}>
        <Trash2 />
        Delete room
      </Button>
    </aside>
  );
}

function OpeningInspector({
  opening,
  room,
  unit,
  snapToGrid,
  onChange,
  onDelete,
}: {
  opening: Opening;
  room: Room;
  unit: DisplayUnit;
  snapToGrid: boolean;
  onChange: (partial: OpeningUpdate) => void;
  onDelete: () => void;
}) {
  const lengthUnit: LengthUnit = unit === "ft" ? "ft" : "m";
  const edgeLength = edgeFrame(room, opening.edge).length;
  const maxOffset = Math.max(0, edgeLength - opening.widthMeters);
  const swing = opening.swingDirection ?? "inward-left";

  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 border-t border-border bg-background p-4 md:w-72 md:border-t-0 md:border-l">
      <div>
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Inspector</p>
        <p className="text-sm font-semibold tracking-tight">{opening.type === "door" ? "Door" : "Window"}</p>
        <p className="text-xs text-muted-foreground">{EDGE_LABEL[opening.edge]}</p>
      </div>
      <LengthField
        key={`${opening.id}-w-${lengthUnit}`}
        label="Width"
        meters={opening.widthMeters}
        unit={lengthUnit}
        onCommit={(widthMeters) => onChange({ widthMeters })}
      />
      <label className="grid gap-1.5">
        <span className="flex items-center justify-between text-xs text-muted-foreground">
          Position along wall
          <span className="tabular-nums text-foreground">
            {formatLength(convertLength(opening.offsetMeters, "m", lengthUnit))} {lengthUnit}
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={maxOffset}
          step={snapToGrid ? 0.25 : 0.01}
          value={Math.min(opening.offsetMeters, maxOffset)}
          aria-label="Position along wall"
          className="w-full accent-foreground"
          onChange={(event) => onChange({ offsetMeters: Number(event.target.value) })}
        />
      </label>
      {opening.type === "door" ? (
        <div className="grid gap-1.5">
          <p className="text-xs text-muted-foreground">Swing</p>
          <div className="grid grid-cols-2 gap-1">
            {SWINGS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={swing === item.id}
                className={cn(
                  "h-7 rounded-md px-2 text-xs",
                  swing === item.id ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-muted/80",
                )}
                onClick={() => onChange({ swingDirection: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <Button type="button" variant="destructive" className="mt-auto" onClick={onDelete}>
        <Trash2 />
        Delete {opening.type}
      </Button>
    </aside>
  );
}

function NameField({ value, onCommit }: { value: string; onCommit: (name: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    setText(value);
  }, [value]);
  return (
    <label className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">Name</span>
      <Input
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const next = text.trim();
          if (next.length > 0 && next !== value) onCommit(next);
          else setText(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );
}

function LengthField({
  label,
  meters,
  unit,
  onCommit,
}: {
  label: string;
  meters: number;
  unit: LengthUnit;
  onCommit: (meters: number) => void;
}) {
  const [text, setText] = useState(() => lengthText(meters, unit));
  useEffect(() => {
    setText(lengthText(meters, unit));
  }, [meters, unit]);
  return (
    <label className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="relative">
        <Input
          inputMode="decimal"
          value={text}
          className="pr-7 tabular-nums"
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            const parsed = toMeters(text, unit);
            if (parsed == null || Math.abs(parsed - meters) < 0.0005) {
              setText(lengthText(meters, unit));
              return;
            }
            onCommit(parsed);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-muted-foreground">{unit}</span>
      </div>
    </label>
  );
}

function CompliancePill({ label, value, tone }: { label: string; value: string; tone: "ok" | "bad" | "neutral" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
        tone === "ok" && "border-emerald-200 bg-emerald-50 text-emerald-800",
        tone === "bad" && "border-red-200 bg-red-50 text-red-700",
        tone === "neutral" && "border-border bg-background text-foreground",
      )}
    >
      <span className={cn("text-[11px]", tone === "neutral" ? "text-muted-foreground" : "opacity-80")}>{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </span>
  );
}

function UnitButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "h-7 rounded-md px-2.5 text-xs font-medium",
        pressed ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function DockButton({
  label,
  pressed = false,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-4",
        pressed && "bg-foreground text-background hover:bg-foreground hover:text-background",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function WallKindButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "h-6 rounded-md px-2 text-[11px] font-medium",
        pressed ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function isSpaceCategory(value: string): value is SpaceCategory {
  return value === "habitable" || value === "balcony" || value === "terrace" || value === "common";
}

function UnitField({ room, floorId }: { room: Room; floorId: string }) {
  const units = useFloorplanStore((state) => state.units);
  const addUnit = useFloorplanStore((state) => state.addUnit);
  const assignRoomToUnit = useFloorplanStore((state) => state.assignRoomToUnit);
  const [name, setName] = useState("");
  const floorUnits = units.filter((unit) => unit.floorId === floorId);
  const items = {
    [UNASSIGNED_UNIT]: "Unassigned",
    ...Object.fromEntries(floorUnits.map((unit) => [unit.id, unit.name])),
  };
  const selected = room.unitId && floorUnits.some((unit) => unit.id === room.unitId) ? room.unitId : UNASSIGNED_UNIT;

  if (room.spaceCategory === "common") {
    return (
      <p className="text-xs text-muted-foreground">Common areas stay unassigned.</p>
    );
  }

  return (
    <div className="grid gap-2">
      <label className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">Unit</span>
        <Select
          items={items}
          value={selected}
          onValueChange={(value) => {
            if (!value) return;
            assignRoomToUnit(room.id, value === UNASSIGNED_UNIT ? null : value);
          }}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNASSIGNED_UNIT}>Unassigned</SelectItem>
            {floorUnits.map((unit) => (
              <SelectItem key={unit.id} value={unit.id}>
                {unit.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          const id = addUnit(name, floorId);
          if (!id) return;
          assignRoomToUnit(room.id, id);
          setName("");
        }}
      >
        <Input
          value={name}
          placeholder="Flat 1A"
          aria-label="New unit name"
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" variant="outline" size="sm" disabled={name.trim().length === 0}>
          Add
        </Button>
      </form>
    </div>
  );
}

function isPreset(kind: string): kind is RoomPreset {
  return Object.prototype.hasOwnProperty.call(ROOM_PRESETS, kind);
}

function lengthText(meters: number, unit: LengthUnit): string {
  return formatLength(convertLength(meters, "m", unit));
}

function formatPair(width: number, height: number, unit: DisplayUnit): string {
  const display: LengthUnit = unit === "ft" ? "ft" : "m";
  return `${lengthText(width, display)}×${lengthText(height, display)}`;
}

function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value)}%`;
}

function formatRatio(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
}

function blurField() {
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
}
