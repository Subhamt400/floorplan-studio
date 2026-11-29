"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type Konva from "konva";
import { Group, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import { checkFloorCompliance } from "@/engine/geometry/complianceCheck";
import { boundingBox, type PlotSide } from "@/engine/geometry/polygon";
import { SNAP_STEP_M, snapMeters, snapSize } from "@/engine/geometry/rooms";
import { convertLength, type LengthUnit } from "@/engine/geometry/units";
import { formatLength, facingFromEdge } from "@/components/wizard/draft";
import { PIXELS_PER_METER } from "@/components/canvas/scale";
import { subscribeCanvasCommands } from "@/components/canvas/canvasCommands";
import { setbackZones } from "@/components/canvas/setbackZones";
import { useFloorplanStore, type DisplayUnit } from "@/store/useFloorplanStore";
import type { Room } from "@/types/floorplan";

const MIN_SCALE = 0.15;
const MAX_SCALE = 6;
const LABEL = "Geist, ui-sans-serif, system-ui, sans-serif";

interface View {
  x: number;
  y: number;
  scale: number;
}

interface PxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function lengthUnit(unit: DisplayUnit): LengthUnit {
  return unit === "ft" ? "ft" : "m";
}

function formatDistance(meters: number, unit: DisplayUnit): string {
  return `${formatLength(convertLength(meters, "m", lengthUnit(unit)))} ${lengthUnit(unit)}`;
}

function formatPair(width: number, height: number, unit: DisplayUnit): string {
  const display = lengthUnit(unit);
  const w = formatLength(convertLength(width, "m", display));
  const h = formatLength(convertLength(height, "m", display));
  return `${w} × ${h} ${display}`;
}

function meterToPx(x: number, y: number): { x: number; y: number } {
  return { x: x * PIXELS_PER_METER, y: -y * PIXELS_PER_METER };
}

function rectToPx(x: number, y: number, width: number, height: number): PxRect {
  return {
    x: x * PIXELS_PER_METER,
    y: -(y + height) * PIXELS_PER_METER,
    width: width * PIXELS_PER_METER,
    height: height * PIXELS_PER_METER,
  };
}

function unionRect(a: PxRect, b: PxRect): PxRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.width, b.x + b.width);
  const bottom = Math.max(a.y + a.height, b.y + b.height);
  return { x, y, width: right - x, height: bottom - y };
}

function roadRect(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  facing: PlotSide,
  roadWidthM: number,
): PxRect {
  const gap = 0.15;
  const width = maxX - minX;
  const height = maxY - minY;
  switch (facing) {
    case "south":
      return rectToPx(minX, minY - gap - roadWidthM, width, roadWidthM);
    case "north":
      return rectToPx(minX, maxY + gap, width, roadWidthM);
    case "west":
      return rectToPx(minX - gap - roadWidthM, minY, roadWidthM, height);
    case "east":
      return rectToPx(maxX + gap, minY, roadWidthM, height);
  }
}

function fitView(width: number, height: number, content: PxRect): View {
  const pad = 72;
  const availableW = Math.max(width - pad * 2, 40);
  const availableH = Math.max(height - pad * 2, 40);
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(availableW / content.width, availableH / content.height)));
  return {
    scale,
    x: (width - content.width * scale) / 2 - content.x * scale,
    y: (height - content.height * scale) / 2 - content.y * scale,
  };
}

function gridStepMeters(pixelsPerMeterOnScreen: number): number {
  if (pixelsPerMeterOnScreen < 10) return 5;
  if (pixelsPerMeterOnScreen < 22) return 1;
  return 0.5;
}

export function FloorplanCanvas() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const roomNodes = useRef(new Map<string, Konva.Group>());
  const fittedToken = useRef("");

  const plot = useFloorplanStore((state) => state.plot);
  const floors = useFloorplanStore((state) => state.floors);
  const activeFloorId = useFloorplanStore((state) => state.activeFloorId);
  const compliance = useFloorplanStore((state) => state.compliance);
  const displayUnit = useFloorplanStore((state) => state.displayUnit);
  const selectedRoomId = useFloorplanStore((state) => state.selectedRoomId);
  const snapToGrid = useFloorplanStore((state) => state.snapToGrid);
  const activeTool = useFloorplanStore((state) => state.activeTool);
  const updateRoom = useFloorplanStore((state) => state.updateRoom);
  const selectRoom = useFloorplanStore((state) => state.selectRoom);

  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View>({ x: 40, y: 40, scale: 1 });

  const activeFloor = floors.find((floor) => floor.id === activeFloorId) ?? null;
  const rooms = activeFloor?.rooms ?? [];
  const facing = facingFromEdge(plot.frontEdgeIndex);
  const box = boundingBox(plot.boundary);

  const roomCheck = useMemo(
    () => checkFloorCompliance(rooms, floors, plot.areaSqM, compliance.buildableEnvelope),
    [rooms, floors, plot.areaSqM, compliance.buildableEnvelope],
  );
  const breaching = useMemo(() => new Set(roomCheck.breachingRoomIds), [roomCheck.breachingRoomIds]);

  const fitToken = `${plot.boundary.map((point) => `${point.x},${point.y}`).join(" ")}|${plot.frontEdgeIndex}|${plot.abuttingRoadWidthM}`;

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const rect = element.getBoundingClientRect();
      const width = Math.floor(rect.width);
      const height = Math.floor(rect.height);
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const block = (event: WheelEvent) => event.preventDefault();
    element.addEventListener("wheel", block, { passive: false });
    return () => element.removeEventListener("wheel", block);
  }, []);

  useEffect(() => {
    if (size.width < 20 || size.height < 20) return;
    if (fittedToken.current === fitToken) return;
    const content = contentBounds(plot.boundary, facing, plot.abuttingRoadWidthM);
    if (!content) return;
    fittedToken.current = fitToken;
    setView(fitView(size.width, size.height, content));
  }, [fitToken, facing, plot.abuttingRoadWidthM, plot.boundary, size.width, size.height]);

  useEffect(() => {
    return subscribeCanvasCommands((command) => {
      const stage = stageRef.current;
      if (!stage || stage.width() < 20 || stage.height() < 20) return;
      if (command === "fit") {
        const state = useFloorplanStore.getState();
        const content = contentBounds(state.plot.boundary, facingFromEdge(state.plot.frontEdgeIndex), state.plot.abuttingRoadWidthM);
        if (!content) return;
        setView(fitView(stage.width(), stage.height(), content));
        return;
      }
      const oldScale = stage.scaleX();
      const factor = command === "zoom-in" ? 1.2 : 1 / 1.2;
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, oldScale * factor));
      const center = { x: stage.width() / 2, y: stage.height() / 2 };
      const point = {
        x: (center.x - stage.x()) / oldScale,
        y: (center.y - stage.y()) / oldScale,
      };
      setView({
        scale,
        x: center.x - point.x * scale,
        y: center.y - point.y * scale,
      });
    });
  }, []);

  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selectedRoomId ? roomNodes.current.get(selectedRoomId) : undefined;
    transformer.nodes(activeTool === "select" && node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  }, [selectedRoomId, activeTool, rooms]);

  function onWheel(event: Konva.KonvaEventObject<WheelEvent>) {
    event.evt.preventDefault();
    const stage = stageRef.current;
    const pointer = stage?.getPointerPosition();
    if (!stage || !pointer) return;
    const oldScale = stage.scaleX();
    const point = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, oldScale * Math.exp(-event.evt.deltaY * 0.0015)));
    setView({
      scale,
      x: pointer.x - point.x * scale,
      y: pointer.y - point.y * scale,
    });
  }

  function onStageDragEnd(event: Konva.KonvaEventObject<DragEvent>) {
    if (event.target !== stageRef.current) return;
    setView((current) => ({ ...current, x: event.target.x(), y: event.target.y() }));
  }

  function onStageClick(event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    const stage = stageRef.current;
    if (!stage) return;
    if (event.target === stage || event.target.name() === "canvas-bg") {
      selectRoom(null);
    }
  }

  const registerRoom = useCallback((id: string, node: Konva.Group | null) => {
    if (node) roomNodes.current.set(id, node);
    else roomNodes.current.delete(id);
  }, []);

  const frontHatch = useMemo(() => createHatch("rgba(245, 158, 11, 0.16)", "rgba(180, 83, 9, 0.38)"), []);
  const sideHatch = useMemo(() => createHatch("rgba(239, 68, 68, 0.1)", "rgba(185, 28, 28, 0.28)"), []);
  const grid = useMemo(() => buildGrid(view, size.width, size.height), [view, size.width, size.height]);

  return (
    <div
      ref={hostRef}
      className={activeTool === "pan" ? "h-full w-full cursor-grab bg-background active:cursor-grabbing" : "h-full w-full bg-background"}
      aria-label="Drawing canvas"
    >
      {size.width > 0 && size.height > 0 ? (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          x={view.x}
          y={view.y}
          scaleX={view.scale}
          scaleY={view.scale}
          draggable
          onWheel={onWheel}
          onDragEnd={onStageDragEnd}
          onClick={onStageClick}
          onTap={onStageClick}
        >
          <Layer>
            <Rect name="canvas-bg" x={-20000} y={-20000} width={40000} height={40000} fill="#fafafa" />
            {grid.map((line) => (
              <Line key={line.id} points={line.points} stroke={line.stroke} strokeWidth={1} strokeScaleEnabled={false} listening={false} />
            ))}
          </Layer>
          <Layer listening={false}>
            {box && plot.abuttingRoadWidthM > 0 ? (
              <RoadBand
                box={box}
                facing={facing}
                roadWidthM={plot.abuttingRoadWidthM}
                label={formatDistance(plot.abuttingRoadWidthM, displayUnit)}
                scale={view.scale}
              />
            ) : null}
            {box ? (
              <PlotDrawing
                boundaryPoints={plot.boundary.flatMap((point) => {
                  const px = meterToPx(point.x, point.y);
                  return [px.x, px.y];
                })}
                box={box}
                facing={facing}
                setbacks={compliance.setbacks}
                envelope={compliance.buildableEnvelope}
                frontHatch={frontHatch}
                sideHatch={sideHatch}
                displayUnit={displayUnit}
                scale={view.scale}
              />
            ) : null}
          </Layer>
          <Layer>
            {rooms.map((room) => (
              <RoomShape
                key={room.id}
                room={room}
                unit={displayUnit}
                breach={breaching.has(room.id)}
                draggable={activeTool === "select"}
                snap={snapToGrid}
                register={registerRoom}
                scale={view.scale}
                onSelect={() => selectRoom(room.id)}
                onCommit={(partial) => updateRoom(room.id, partial)}
              />
            ))}
            <Transformer
              ref={transformerRef}
              rotateEnabled={false}
              flipEnabled={false}
              keepRatio={false}
              ignoreStroke
              borderStroke="#18181b"
              anchorStroke="#18181b"
              anchorFill="#ffffff"
              anchorSize={8}
              anchorCornerRadius={2}
              boundBoxFunc={(previous, next) => {
                const minimum = SNAP_STEP_M * PIXELS_PER_METER * view.scale;
                if (next.width < minimum || next.height < minimum) return previous;
                return next;
              }}
            />
          </Layer>
        </Stage>
      ) : null}
    </div>
  );
}

function contentBounds(
  boundary: readonly { x: number; y: number }[],
  facing: PlotSide,
  roadWidthM: number,
): PxRect | null {
  const box = boundingBox(boundary);
  if (!box) return null;
  let bounds = rectToPx(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
  if (roadWidthM > 0) {
    bounds = unionRect(bounds, roadRect(box.minX, box.minY, box.maxX, box.maxY, facing, roadWidthM));
  }
  const margin = 1.4 * PIXELS_PER_METER;
  return {
    x: bounds.x - margin,
    y: bounds.y - margin,
    width: bounds.width + margin * 2,
    height: bounds.height + margin * 2,
  };
}

function buildGrid(view: View, width: number, height: number): { id: string; points: number[]; stroke: string }[] {
  if (width < 20 || height < 20) return [];
  const stepM = gridStepMeters(PIXELS_PER_METER * view.scale);
  const step = stepM * PIXELS_PER_METER;
  const majorEvery = stepM >= 5 ? 1 : stepM >= 1 ? 5 : 2;
  const margin = Math.max(width, height) / Math.max(view.scale, 0.15);
  const left = -view.x / view.scale - margin;
  const top = -view.y / view.scale - margin;
  const right = -view.x / view.scale + width / view.scale + margin;
  const bottom = -view.y / view.scale + height / view.scale + margin;
  const lines: { id: string; points: number[]; stroke: string }[] = [];
  let index = 0;
  for (let x = Math.floor(left / step) * step; x <= right; x += step) {
    const major = Math.round(x / step) % majorEvery === 0;
    lines.push({
      id: `v${index}`,
      points: [x, top, x, bottom],
      stroke: major ? "rgba(24,24,27,0.14)" : "rgba(24,24,27,0.06)",
    });
    index += 1;
    if (index > 400) break;
  }
  index = 0;
  for (let y = Math.floor(top / step) * step; y <= bottom; y += step) {
    const major = Math.round(y / step) % majorEvery === 0;
    lines.push({
      id: `h${index}`,
      points: [left, y, right, y],
      stroke: major ? "rgba(24,24,27,0.14)" : "rgba(24,24,27,0.06)",
    });
    index += 1;
    if (index > 400) break;
  }
  return lines;
}

function createHatch(fill: string, stroke: string): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 10;
  canvas.height = 10;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = fill;
  context.fillRect(0, 0, 10, 10);
  context.strokeStyle = stroke;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(0, 10);
  context.lineTo(10, 0);
  context.stroke();
  return canvas;
}

function RoadBand({
  box,
  facing,
  roadWidthM,
  label,
  scale,
}: {
  box: { minX: number; minY: number; maxX: number; maxY: number };
  facing: PlotSide;
  roadWidthM: number;
  label: string;
  scale: number;
}) {
  const rect = roadRect(box.minX, box.minY, box.maxX, box.maxY, facing, roadWidthM);
  const fontSize = 12 / scale;
  const alongRoad = facing === "east" || facing === "west";
  const textWidth = alongRoad ? rect.height : rect.width;
  return (
    <>
      <Rect x={rect.x} y={rect.y} width={rect.width} height={rect.height} fill="#d7e0ea" cornerRadius={4 / scale} />
      <Text
        x={rect.x + rect.width / 2}
        y={rect.y + rect.height / 2}
        width={textWidth}
        offsetX={textWidth / 2}
        offsetY={fontSize / 2}
        rotation={alongRoad ? -90 : 0}
        text={`Road ${label}`}
        align="center"
        fontFamily={LABEL}
        fontSize={fontSize}
        fill="#334155"
      />
    </>
  );
}

function PlotDrawing({
  boundaryPoints,
  box,
  facing,
  setbacks,
  envelope,
  frontHatch,
  sideHatch,
  displayUnit,
  scale,
}: {
  boundaryPoints: number[];
  box: { minX: number; minY: number; maxX: number; maxY: number };
  facing: PlotSide;
  setbacks: { front: number; rear: number; side1: number; side2: number };
  envelope: { x: number; y: number; width: number; height: number };
  frontHatch: HTMLCanvasElement | null;
  sideHatch: HTMLCanvasElement | null;
  displayUnit: DisplayUnit;
  scale: number;
}) {
  const zones = setbackZones(box, facing, setbacks);
  const envelopePx = envelope.width > 0 && envelope.height > 0 ? rectToPx(envelope.x, envelope.y, envelope.width, envelope.height) : null;
  const widthLabel = formatDistance(box.maxX - box.minX, displayUnit);
  const depthLabel = formatDistance(box.maxY - box.minY, displayUnit);
  const widthOnNorth = facing !== "north";
  const depthOnWest = facing !== "west";

  return (
    <>
      <Line points={boundaryPoints} closed fill="#f3eee6" />
      {zones.map((zone) => {
        const rect = rectToPx(zone.x, zone.y, zone.width, zone.height);
        return (
          <Rect
            key={zone.key}
            x={rect.x}
            y={rect.y}
            width={rect.width}
            height={rect.height}
            fillPatternImage={((zone.key === "front" || zone.key === "rear" ? frontHatch : sideHatch) ?? undefined) as HTMLImageElement | undefined}
            fillPatternRepeat="repeat"
          />
        );
      })}
      {envelopePx ? (
        <Rect
          x={envelopePx.x}
          y={envelopePx.y}
          width={envelopePx.width}
          height={envelopePx.height}
          stroke="#059669"
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          dash={[7, 5]}
        />
      ) : null}
      <Line points={boundaryPoints} closed stroke="#1c1917" strokeWidth={1.75} strokeScaleEnabled={false} />
      <DimensionLabel
        box={box}
        edge={widthOnNorth ? "north" : "south"}
        text={widthLabel}
        scale={scale}
      />
      <DimensionLabel
        box={box}
        edge={depthOnWest ? "west" : "east"}
        text={depthLabel}
        scale={scale}
      />
      <NorthMark box={box} scale={scale} />
    </>
  );
}

function DimensionLabel({
  box,
  edge,
  text,
  scale,
}: {
  box: { minX: number; minY: number; maxX: number; maxY: number };
  edge: "north" | "south" | "east" | "west";
  text: string;
  scale: number;
}) {
  const offset = 0.9;
  const fontSize = 12 / scale;
  const tick = 7 / scale;
  const horizontal = edge === "north" || edge === "south";
  const meterY = edge === "north" ? box.maxY + offset : box.minY - offset;
  const meterX = edge === "west" ? box.minX - offset : box.maxX + offset;
  const start = horizontal ? meterToPx(box.minX, meterY) : meterToPx(meterX, box.minY);
  const end = horizontal ? meterToPx(box.maxX, meterY) : meterToPx(meterX, box.maxY);
  const x = horizontal ? (start.x + end.x) / 2 : start.x;
  const y = horizontal ? start.y : (start.y + end.y) / 2;
  const ticks = horizontal
    ? [
        [start.x, start.y - tick, start.x, start.y + tick],
        [end.x, end.y - tick, end.x, end.y + tick],
      ]
    : [
        [start.x - tick, start.y, start.x + tick, start.y],
        [end.x - tick, end.y, end.x + tick, end.y],
      ];
  return (
    <>
      <Line points={[start.x, start.y, end.x, end.y]} stroke="#71717a" strokeWidth={1} strokeScaleEnabled={false} />
      {ticks.map((points) => (
        <Line key={points.join(",")} points={points} stroke="#71717a" strokeWidth={1} strokeScaleEnabled={false} />
      ))}
      <Text
        x={horizontal ? x : edge === "west" ? x - fontSize : x + fontSize}
        y={horizontal ? (edge === "north" ? y - fontSize * 1.2 : y + fontSize * 0.35) : y}
        text={text}
        rotation={horizontal ? 0 : -90}
        offsetX={text.length * fontSize * 0.28}
        offsetY={horizontal ? 0 : fontSize * 0.5}
        fontFamily={LABEL}
        fontSize={fontSize}
        fill="#3f3f46"
      />
    </>
  );
}

function NorthMark({
  box,
  scale,
}: {
  box: { minX: number; minY: number; maxX: number; maxY: number };
  scale: number;
}) {
  const point = meterToPx((box.minX + box.maxX) / 2, box.maxY - 0.45);
  const fontSize = 11 / scale;
  return (
    <Text
      x={point.x}
      y={point.y}
      text="N"
      offsetX={fontSize * 0.35}
      offsetY={fontSize}
      fontFamily={LABEL}
      fontSize={fontSize}
      fontStyle="bold"
      fill="#a1a1aa"
    />
  );
}

function RoomShape({
  room,
  unit,
  breach,
  draggable,
  snap,
  scale,
  register,
  onSelect,
  onCommit,
}: {
  room: Room;
  unit: DisplayUnit;
  breach: boolean;
  draggable: boolean;
  snap: boolean;
  scale: number;
  register: (id: string, node: Konva.Group | null) => void;
  onSelect: () => void;
  onCommit: (partial: { x: number; y: number; width: number; height: number }) => void;
}) {
  const groupRef = useRef<Konva.Group>(null);
  const sizeLabelRef = useRef<Konva.Text>(null);
  const rect = rectToPx(room.x, room.y, room.width, room.height);
  const fontSize = Math.min(14 / scale, rect.height * 0.22, rect.width * 0.16);

  function commitFromNode(node: Konva.Group) {
    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    const width = snapSize(room.width * scaleX, snap);
    const height = snapSize(room.height * scaleY, snap);
    const x = snapMeters(node.x() / PIXELS_PER_METER, snap);
    const y = snapMeters(-node.y() / PIXELS_PER_METER - room.height * scaleY, snap);
    node.scaleX(1);
    node.scaleY(1);
    onCommit({ x, y, width, height });
  }

  return (
    <Group
      ref={(node) => {
        groupRef.current = node;
        register(room.id, node);
      }}
      x={rect.x}
      y={rect.y}
      draggable={draggable}
      onMouseDown={(event) => {
        if (!draggable) return;
        event.cancelBubble = true;
        onSelect();
      }}
      onTap={(event) => {
        if (!draggable) return;
        event.cancelBubble = true;
        onSelect();
      }}
      onDragMove={(event) => {
        if (!snap) return;
        const node = event.target;
        const x = snapMeters(node.x() / PIXELS_PER_METER, true);
        const y = snapMeters(-node.y() / PIXELS_PER_METER - room.height, true);
        node.position({
          x: x * PIXELS_PER_METER,
          y: -(y + room.height) * PIXELS_PER_METER,
        });
      }}
      onDragEnd={(event) => {
        const node = groupRef.current;
        if (!node || event.target !== (node as Konva.Node)) return;
        commitFromNode(node);
      }}
      onTransform={() => {
        const node = groupRef.current;
        const label = sizeLabelRef.current;
        if (!node || !label) return;
        label.text(formatPair(room.width * node.scaleX(), room.height * node.scaleY(), unit));
        label.getLayer()?.batchDraw();
      }}
      onTransformEnd={() => {
        const node = groupRef.current;
        if (!node) return;
        commitFromNode(node);
      }}
    >
      <Rect
        width={rect.width}
        height={rect.height}
        fill={breach ? "rgba(254, 226, 226, 0.94)" : room.color || "#ffffff"}
        stroke={breach ? "#dc2626" : "#18181b"}
        strokeWidth={breach ? 2 : 1.25}
        strokeScaleEnabled={false}
        cornerRadius={2}
        shadowColor={breach ? "#ef4444" : undefined}
        shadowBlur={breach ? 18 : 0}
        shadowOpacity={breach ? 0.55 : 0}
        shadowForStrokeEnabled={breach}
      />
      <Text
        width={rect.width}
        y={rect.height / 2 - fontSize}
        text={room.name}
        align="center"
        fontFamily={LABEL}
        fontSize={fontSize}
        fontStyle="bold"
        fill="#18181b"
        listening={false}
      />
      <Text
        ref={sizeLabelRef}
        width={rect.width}
        y={rect.height / 2 + fontSize * 0.15}
        text={formatPair(room.width, room.height, unit)}
        align="center"
        fontFamily={LABEL}
        fontSize={fontSize * 0.85}
        fill={breach ? "#b91c1c" : "#71717a"}
        listening={false}
      />
    </Group>
  );
}
