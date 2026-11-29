"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Fullscreen,
  Hand,
  Magnet,
  MousePointer2,
  Pencil,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useStore } from "zustand";
import { FloorplanCanvasHost } from "@/components/canvas/FloorplanCanvasHost";
import { requestCanvasCommand } from "@/components/canvas/canvasCommands";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatLength, measurePlot, toMeters } from "@/components/wizard/draft";
import { checkFloorCompliance } from "@/engine/geometry/complianceCheck";
import { convertLength, type LengthUnit } from "@/engine/geometry/units";
import { cn } from "@/lib/utils";
import { ROOM_PRESETS, useFloorplanStore, type DisplayUnit, type RoomPreset } from "@/store/useFloorplanStore";
import type { Room } from "@/types/floorplan";

const PRESET_ORDER = Object.keys(ROOM_PRESETS) as RoomPreset[];

const TYPE_ITEMS = Object.fromEntries(PRESET_ORDER.map((key) => [key, ROOM_PRESETS[key].name]));

const JURISDICTION_LABEL: Record<string, string> = {
  kmc: "KMC",
  hmc: "HMC",
  "wb-municipal-2007": "WB Municipality",
};

export function StudioWorkspace() {
  const plot = useFloorplanStore((state) => state.plot);
  const floors = useFloorplanStore((state) => state.floors);
  const activeFloorId = useFloorplanStore((state) => state.activeFloorId);
  const compliance = useFloorplanStore((state) => state.compliance);
  const displayUnit = useFloorplanStore((state) => state.displayUnit);
  const selectedRoomId = useFloorplanStore((state) => state.selectedRoomId);
  const activeTool = useFloorplanStore((state) => state.activeTool);
  const snapToGrid = useFloorplanStore((state) => state.snapToGrid);
  const setDisplayUnit = useFloorplanStore((state) => state.setDisplayUnit);
  const setActiveFloor = useFloorplanStore((state) => state.setActiveFloor);
  const setActiveTool = useFloorplanStore((state) => state.setActiveTool);
  const toggleSnap = useFloorplanStore((state) => state.toggleSnap);
  const addRoom = useFloorplanStore((state) => state.addRoom);
  const deleteRoom = useFloorplanStore((state) => state.deleteRoom);

  const canUndo = useStore(useFloorplanStore.temporal, (state) => state.pastStates.length > 0);
  const canRedo = useStore(useFloorplanStore.temporal, (state) => state.futureStates.length > 0);

  const activeFloor = floors.find((floor) => floor.id === activeFloorId) ?? null;
  const rooms = activeFloor?.rooms ?? [];
  const selected = rooms.find((room) => room.id === selectedRoomId) ?? null;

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
      if (isTypingTarget(event.target)) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        const id = useFloorplanStore.getState().selectedRoomId;
        if (!id) return;
        event.preventDefault();
        useFloorplanStore.getState().deleteRoom(id);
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
          <Button type="button" variant="outline" size="sm" onClick={() => useFloorplanStore.setState({ wizardCompleted: false })}>
            <Pencil />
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
        </div>

        <div className="flex items-center justify-end gap-1.5">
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

        <div className="relative min-h-0 min-w-0 flex-1">
          <FloorplanCanvasHost />
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-3">
            <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-border bg-background/95 p-1 shadow-lg backdrop-blur-sm">
              <DockButton label="Select" pressed={activeTool === "select"} onClick={() => setActiveTool("select")}>
                <MousePointer2 />
              </DockButton>
              <DockButton label="Pan" pressed={activeTool === "pan"} onClick={() => setActiveTool("pan")}>
                <Hand />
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

        {selected ? (
          <RoomInspector room={selected} unit={displayUnit} onDelete={() => deleteRoom(selected.id)} />
        ) : null}
      </div>
    </div>
  );
}

function RoomInspector({ room, unit, onDelete }: { room: Room; unit: DisplayUnit; onDelete: () => void }) {
  const updateRoom = useFloorplanStore((state) => state.updateRoom);
  const lengthUnit: LengthUnit = unit === "ft" ? "ft" : "m";
  const preset = isPreset(room.kind) ? room.kind : "living";

  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 border-t border-border bg-background p-4 md:w-72 md:border-t-0 md:border-l">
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
      <Button type="button" variant="destructive" className="mt-auto" onClick={onDelete}>
        <Trash2 />
        Delete room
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
