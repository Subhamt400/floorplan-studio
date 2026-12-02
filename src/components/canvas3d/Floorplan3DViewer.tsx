"use client";

import { useMemo, useRef, useState, useEffect, useCallback } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  OrbitControls,
  Environment,
  ContactShadows,
  Html,
  PerspectiveCamera,
  PointerLockControls,
} from "@react-three/drei";
import * as THREE from "three";
import { useFloorplanStore, type DisplayUnit } from "@/store/useFloorplanStore";
import type { Floor, Opening, Point, Room, Wall } from "@/types/floorplan";
import { resolveWalls, wallBounds } from "@/engine/geometry/walls";
import { edgeFrame } from "@/engine/geometry/openings";
import { boundingBox, type PlotSide } from "@/engine/geometry/polygon";
import { convertLength, type LengthUnit } from "@/engine/geometry/units";
import { formatLength } from "@/components/wizard/draft";

const FLOOR_HEIGHT = 3.0;
const SLAB_THICKNESS = 0.15;
const EYE_HEIGHT = 1.65;
const PLINTH_HEIGHT = 0.3;
const BOUNDARY_WALL_HEIGHT = 0.6;
const GATE_WIDTH = 3.5;
const COMPASS_RADIUS_OFFSET = 6; // meters outside plot bounds
const COMPASS_MARKER_SIZE = 1.2;
const COMPASS_LABEL_HEIGHT = 1.5;
const WALK_SPEED = 2.5;
const SPRINT_SPEED = 6.0;
const MOUSE_SENSITIVITY = 0.002;

interface ViewerState {
  activeFloorIndex: number;
  showSetbacks: boolean;
  showBuildableZone: boolean;
  cameraMode: "dollhouse" | "walkthrough";
  walkSpeed: number;
  showAllFloors: boolean;
  showRoomLabels: boolean;
  // Walkthrough state
  isPointerLocked: boolean;
  cameraPitch: number;
  cameraYaw: number;
  currentLocation: string;
  currentFacing: string;
}

function formatDistance(meters: number, unit: DisplayUnit): string {
  const display: LengthUnit = unit === "ft" ? "ft" : "m";
  return `${formatLength(convertLength(meters, "m", display))} ${display}`;
}

function formatRoomDimensions(room: Room, displayUnit: DisplayUnit): string {
  const display: LengthUnit = displayUnit === "ft" ? "ft" : "m";
  const width = formatLength(convertLength(room.width, "m", display));
  const height = formatLength(convertLength(room.height, "m", display));
  return `${width} × ${height} ${display}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Materials & Color Palette
// ─────────────────────────────────────────────────────────────────────────────

const MATERIALS = {
  // Ground & neighborhood
  earth: { color: "#b8a896", roughness: 0.95, metalness: 0.0 },
  grass: { color: "#8fa578", roughness: 0.98, metalness: 0.0 },

  // Road
  asphalt: { color: "#2d2d2d", roughness: 0.9, metalness: 0.05 },
  roadMarking: { color: "#ffffff", roughness: 0.5, metalness: 0.0 },
  curb: { color: "#d4d4d4", roughness: 0.85, metalness: 0.0 },
  sidewalk: { color: "#e8e8e8", roughness: 0.9, metalness: 0.0 },

  // Plot
  plotPad: { color: "#c9c0b0", roughness: 0.92, metalness: 0.0 },
  boundaryWall: { color: "#a89d8d", roughness: 0.9, metalness: 0.05 },
  boundaryWallCap: { color: "#6b6358", roughness: 0.7, metalness: 0.1 },
  gatePillar: { color: "#8b8275", roughness: 0.85, metalness: 0.05 },
  gatePillarCap: { color: "#5a544c", roughness: 0.6, metalness: 0.15 },
  plinth: { color: "#b8af9e", roughness: 0.9, metalness: 0.02 },

  // Building exterior
  extWall: { color: "#f2efe8", roughness: 0.85, metalness: 0.02 },
  extWallCap: { color: "#2d2d2d", roughness: 0.6, metalness: 0.15 },
  intWall: { color: "#e8e4dc", roughness: 0.88, metalness: 0.02 },

  // Room floor finishes (per type)
  floorFinishes: {
    "master-bedroom": { color: "#d4b896", roughness: 0.7, metalness: 0.05 },  // warm wood
    "bedroom": { color: "#d4b896", roughness: 0.7, metalness: 0.05 },
    "living": { color: "#d4b896", roughness: 0.7, metalness: 0.05 },
    "kitchen": { color: "#e8e0d0", roughness: 0.4, metalness: 0.02 },  // light ceramic tile
    "bathroom": { color: "#e8e0d0", roughness: 0.4, metalness: 0.02 },
    "balcony": { color: "#a8a090", roughness: 0.85, metalness: 0.02 },  // textured concrete
    "terrace": { color: "#a8a090", roughness: 0.85, metalness: 0.02 },
    "staircase": { color: "#a8a090", roughness: 0.85, metalness: 0.02 },
    "parking": { color: "#989080", roughness: 0.9, metalness: 0.02 },
    "shopfront": { color: "#e8e0d0", roughness: 0.4, metalness: 0.02 },
    "common": { color: "#b8b0a0", roughness: 0.85, metalness: 0.02 },
  },

  // Doors & windows
  doorFrame: { color: "#5d4e3d", roughness: 0.65, metalness: 0.1 },
  doorLeaf: { color: "#8b6f47", roughness: 0.7, metalness: 0.05 },
  windowFrame: { color: "#4a4540", roughness: 0.6, metalness: 0.1 },
  glazing: { color: "#88c0d0", roughness: 0.02, metalness: 0.9, transmission: 0.8, opacity: 0.15, ior: 1.5 },

  // Selection highlight
  selection: { color: "#fbbf24", roughness: 0.3, metalness: 0.3 },

  // Cardinal directions
  northArrow: { color: "#c0392b", roughness: 0.2, metalness: 0.8 },
  cardinalLabel: { color: "#2d2d2d", roughness: 0.8, metalness: 0.05 },

  // Ground Compass (outside plot)
  compassMarker: { color: "#1a1a2e", roughness: 0.3, metalness: 0.7 },
  compassMarkerNorth: { color: "#c0392b", roughness: 0.2, metalness: 0.8 },
  compassLabel: { color: "#1a1a2e", roughness: 0.8, metalness: 0.1 },
  compassLabelNorth: { color: "#c0392b", roughness: 0.8, metalness: 0.15 },
} as const;

function getFloorFinish(kind: string): { color: string; roughness: number; metalness: number } {
  return MATERIALS.floorFinishes[kind as keyof typeof MATERIALS.floorFinishes] ||
         MATERIALS.floorFinishes.common;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ground, Road & Plot Context
// ─────────────────────────────────────────────────────────────────────────────

function InfiniteGround({ plotBoundary }: { plotBoundary: readonly Point[] }) {
  const box = useMemo(() => boundingBox(plotBoundary), [plotBoundary]);
  if (!box) return null;

  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = -(box.minY + box.maxY) / 2;
  const size = 200; // 200m × 200m infinite ground

  return (
    <group position={[centerX, 0, centerZ]}>
      {/* Base earth plane */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial {...MATERIALS.earth} />
      </mesh>

      {/* Subtle grass texture variation near plot */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <planeGeometry args={[size * 0.6, size * 0.6]} />
        <meshStandardMaterial {...MATERIALS.grass} transparent opacity={0.15} />
      </mesh>
    </group>
  );
}

function RoadWithContext({
  plot,
  facing,
  roadWidthM,
  displayUnit
}: {
  plot: { boundary: readonly Point[]; frontEdgeIndex: number; abuttingRoadWidthM: number };
  facing: PlotSide;
  roadWidthM: number;
  displayUnit: DisplayUnit;
}) {
  const box = useMemo(() => boundingBox(plot.boundary), [plot.boundary]);
  if (!box || roadWidthM <= 0) return null;

  const plotWidth = box.maxX - box.minX;
  const plotDepth = box.maxY - box.minY; // 2D Y extent = 3D Z extent
  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = -(box.minY + box.maxY) / 2;

  // Road extends 6m beyond plot on each end
  const roadExtend = 6;

  // Contract: North=-Z, South=+Z, East=+X, West=-X
  // Road lies FLAT on ground (y = 0.02, thickness 0.04 along Y axis)
  // Plot bounds in 3D: X in [centerX - plotWidth/2, centerX + plotWidth/2]
  //                 Z in [centerZ - plotDepth/2, centerZ + plotDepth/2]
  //                 North edge = centerZ - plotDepth/2 (smaller Z)
  //                 South edge = centerZ + plotDepth/2 (larger Z)
  //                 West edge  = centerX - plotWidth/2 (smaller X)
  //                 East edge  = centerX + plotWidth/2 (larger X)

  let roadX = centerX;
  let roadZ = centerZ;
  let roadWidth = 0;   // along X
  let roadDepth = 0;   // along Z

  if (facing === "west") {
    // Road at West (-X): flat strip along West edge
    // BoxGeometry([roadWidth, 0.04, plotDepth + 12]) at [-roadWidth/2, 0.02, plotDepth/2] relative to plot center
    roadX = centerX - plotWidth / 2 - roadWidthM / 2;
    roadZ = centerZ;
    roadWidth = roadWidthM;
    roadDepth = plotDepth + roadExtend * 2;
  } else if (facing === "east") {
    // Road at East (+X): flat strip along East edge
    // BoxGeometry([roadWidth, 0.04, plotDepth + 12]) at [plotWidth + roadWidth/2, 0.02, plotDepth/2] relative to plot center
    roadX = centerX + plotWidth / 2 + roadWidthM / 2;
    roadZ = centerZ;
    roadWidth = roadWidthM;
    roadDepth = plotDepth + roadExtend * 2;
  } else if (facing === "north") {
    // Road at North (-Z): flat strip along North edge
    // BoxGeometry([plotWidth + 12, 0.04, roadWidth]) at [plotWidth/2, 0.02, -roadWidth/2] relative to plot center
    roadX = centerX;
    roadZ = centerZ - plotDepth / 2 - roadWidthM / 2;
    roadWidth = plotWidth + roadExtend * 2;
    roadDepth = roadWidthM;
  } else { // south
    // Road at South (+Z): flat strip along South edge
    // BoxGeometry([plotWidth + 12, 0.04, roadWidth]) at [plotWidth/2, 0.02, plotDepth + roadWidth/2] relative to plot center
    roadX = centerX;
    roadZ = centerZ + plotDepth / 2 + roadWidthM / 2;
    roadWidth = plotWidth + roadExtend * 2;
    roadDepth = roadWidthM;
  }

  return (
    <group position={[roadX, 0, roadZ]}>
      {/* Asphalt road surface - flat BoxGeometry on ground */}
      <mesh receiveShadow position={[0, 0.02, 0]}>
        <boxGeometry args={[roadWidth, 0.04, roadDepth]} />
        <meshStandardMaterial {...MATERIALS.asphalt} />
      </mesh>

      {/* Center dashed lane markings - thin boxes on road surface */}
      {Array.from({ length: Math.ceil(roadDepth / 3) }).map((_, i) => (
        <mesh key={`marking-${i}`} receiveShadow position={[
          0,
          0.025,
          (i - Math.floor(roadDepth / 6)) * 3
        ]}>
          <boxGeometry args={[0.15, 0.02, 2]} />
          <meshStandardMaterial {...MATERIALS.roadMarking} />
        </mesh>
      ))}

      {/* Bold road label */}
      <Html
        position={[
          facing === "west" || facing === "east" ? 0 : Math.sin(facing === "north" ? Math.PI : 0) * (roadWidthM / 2 + 2),
          0.5,
          facing === "north" || facing === "south" ? 0 : Math.cos(facing === "west" ? -Math.PI / 2 : Math.PI / 2) * (roadWidthM / 2 + 2)
        ]}
        style={{
          fontSize: "13px",
          fontWeight: 600,
          color: "#1a1a1a",
          whiteSpace: "nowrap",
          textShadow: "0 0 4px rgba(255,255,255,0.8)",
          transform: "translate(-50%, -50%)",
        }}
      >
        ROAD · {formatDistance(roadWidthM, displayUnit)} WIDE
      </Html>
    </group>
  );
}

function PlotWithBoundary({ plot, facing, setbacks }: {
  plot: { boundary: readonly Point[]; frontEdgeIndex: number; abuttingRoadWidthM: number };
  facing: PlotSide;
  setbacks: { front: number; rear: number; side1: number; side2: number };
}) {
  const box = useMemo(() => boundingBox(plot.boundary), [plot.boundary]);
  if (!box) return null;

  const plotWidth = box.maxX - box.minX;
  const plotHeight = box.maxY - box.minY;
  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = -(box.minY + box.maxY) / 2;

  return (
    <group position={[centerX, 0, centerZ]}>
      {/* Plot ground pad - slightly raised */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <planeGeometry args={[plotWidth, plotHeight]} />
        <meshStandardMaterial {...MATERIALS.plotPad} />
      </mesh>

      {/* Boundary wall with gate opening - at plot edges */}
      <group position={[0, BOUNDARY_WALL_HEIGHT / 2, 0]}>
        {/* Front wall (road side) - with gate opening */}
        {facing === "south" && (
          <>
            {/* Left of gate - at plot edge Z = +plotHeight/2 (South = +Z) */}
            <mesh castShadow receiveShadow position={[
              -(plotWidth - GATE_WIDTH) / 4,
              0,
              plotHeight / 2
            ]}>
              <boxGeometry args={[(plotWidth - GATE_WIDTH) / 2, BOUNDARY_WALL_HEIGHT, 0.3]} />
              <meshStandardMaterial {...MATERIALS.boundaryWall} />
            </mesh>
            {/* Right of gate */}
            <mesh castShadow receiveShadow position={[
              (plotWidth - GATE_WIDTH) / 4,
              0,
              plotHeight / 2
            ]}>
              <boxGeometry args={[(plotWidth - GATE_WIDTH) / 2, BOUNDARY_WALL_HEIGHT, 0.3]} />
              <meshStandardMaterial {...MATERIALS.boundaryWall} />
            </mesh>
            {/* Gate pillars at plot edge */}
            {[-1, 1].map((side) => (
              <group key={`gate-pillar-${side}`} position={[
                side * GATE_WIDTH / 2,
                BOUNDARY_WALL_HEIGHT / 2 + 0.15,
                plotHeight / 2
              ]}>
                <mesh castShadow receiveShadow>
                  <cylinderGeometry args={[0.3, 0.3, BOUNDARY_WALL_HEIGHT + 0.3]} />
                  <meshStandardMaterial {...MATERIALS.gatePillar} />
                </mesh>
                <mesh castShadow receiveShadow position={[0, (BOUNDARY_WALL_HEIGHT + 0.3) / 2 + 0.05, 0]}>
                  <cylinderGeometry args={[0.4, 0.4, 0.15]} />
                  <meshStandardMaterial {...MATERIALS.gatePillarCap} />
                </mesh>
              </group>
            ))}
            {/* ENTRANCE marker at plot edge */}
            <Html
              position={[0, BOUNDARY_WALL_HEIGHT + 0.6, plotHeight / 2 + 0.5]}
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#2d2d2d",
                whiteSpace: "nowrap",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                textShadow: "0 0 6px rgba(255,255,255,0.9)",
                transform: "translate(-50%, -50%)",
                display: facing === "south" ? "block" : "none",
              }}
            >
              ENTRANCE
            </Html>
          </>
        )}

        {/* Rear wall - at plot edge opposite to road */}
        {facing !== "south" && (
          <mesh castShadow receiveShadow position={[
            0,
            0,
            facing === "north" ? -plotHeight / 2 : plotHeight / 2
          ]}>
            <boxGeometry args={[plotWidth, BOUNDARY_WALL_HEIGHT, 0.3]} />
            <meshStandardMaterial {...MATERIALS.boundaryWall} />
          </mesh>
        )}

        {/* Side walls - at plot edges X = ±plotWidth/2 (West = -X, East = +X) */}
        <mesh castShadow receiveShadow position={[-plotWidth / 2, 0, 0]}>
          <boxGeometry args={[0.3, BOUNDARY_WALL_HEIGHT, plotHeight]} />
          <meshStandardMaterial {...MATERIALS.boundaryWall} />
        </mesh>
        <mesh castShadow receiveShadow position={[plotWidth / 2, 0, 0]}>
          <boxGeometry args={[0.3, BOUNDARY_WALL_HEIGHT, plotHeight]} />
          <meshStandardMaterial {...MATERIALS.boundaryWall} />
        </mesh>

        {/* Wall caps - dark charcoal for contrast */}
        <mesh castShadow receiveShadow position={[0, BOUNDARY_WALL_HEIGHT / 2 + 0.025, 0]}>
          <boxGeometry args={[plotWidth + 0.2, 0.05, plotHeight + 0.2]} />
          <meshStandardMaterial {...MATERIALS.boundaryWallCap} />
        </mesh>
      </group>
    </group>
  );
}

function BuildingPlinth({ floors, plot, facing, compliance }: {
  floors: Floor[];
  plot: { boundary: readonly Point[]; frontEdgeIndex: number; abuttingRoadWidthM: number };
  facing: PlotSide;
  compliance: { setbacks: { front: number; rear: number; side1: number; side2: number }; buildableEnvelope: { x: number; y: number; width: number; height: number } };
}) {
  const box = useMemo(() => boundingBox(plot.boundary), [plot.boundary]);
  if (!box || floors.length === 0) return null;

  const envelope = compliance.buildableEnvelope;
  if (envelope.width <= 0 || envelope.height <= 0) return null;

  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = -(box.minY + box.maxY) / 2;

  // Plinth covers the ground floor footprint + small margin
  const groundFloor = floors[0];
  const minX = Math.min(...groundFloor.rooms.map(r => r.x));
  const maxX = Math.max(...groundFloor.rooms.map(r => r.x + r.width));
  // 2D Y (North) → 3D -Z: room.y is North edge, room.y + room.height is South edge
  const minZ = Math.min(...groundFloor.rooms.map(r => -(r.y + r.height))); // Most North = smallest Z
  const maxZ = Math.max(...groundFloor.rooms.map(r => -r.y));               // Most South = largest Z

  const width = Math.max(envelope.width, maxX - minX + 1);
  const height = Math.max(envelope.height, maxZ - minZ + 1);

  // Envelope: envelope.y is 2D North edge, envelope.y + envelope.height is 2D South edge
  const envelopeCenterZ = -(envelope.y + envelope.height / 2);

  return (
    <group position={[centerX, PLINTH_HEIGHT / 2, centerZ]}>
      <mesh castShadow receiveShadow position={[envelope.x - centerX + width / 2, 0, envelopeCenterZ - centerZ + height / 2]}>
        <boxGeometry args={[width, PLINTH_HEIGHT, height]} />
        <meshStandardMaterial {...MATERIALS.plinth} />
      </mesh>
      {/* Plinth top edge highlight */}
      <mesh castShadow receiveShadow position={[envelope.x - centerX + width / 2, PLINTH_HEIGHT / 2 + 0.01, envelopeCenterZ - centerZ + height / 2]}>
        <boxGeometry args={[width + 0.1, 0.02, height + 0.1]} />
        <meshStandardMaterial color="#9d9484" roughness={0.8} metalness={0.05} />
      </mesh>
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Setback Zones & Buildable Envelope
// ─────────────────────────────────────────────────────────────────────────────

function SetbackZones({ box, facing, setbacks, envelope, showSetbacks, showBuildableZone }: {
  box: { minX: number; minY: number; maxX: number; maxY: number };
  facing: PlotSide;
  setbacks: { front: number; rear: number; side1: number; side2: number };
  envelope: { x: number; y: number; width: number; height: number };
  showSetbacks: boolean;
  showBuildableZone: boolean;
}) {
  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const centerX = useMemo(() => (box.minX + box.maxX) / 2, [box.minX, box.maxX]);
  const centerZ = useMemo(() => -(box.minY + box.maxY) / 2, [box.minY, box.maxY]);
  const plotWidth = useMemo(() => box.maxX - box.minX, [box.minX, box.maxX]);
  const plotHeight = useMemo(() => box.maxY - box.minY, [box.minY, box.maxY]);

  // Contract: front = road-facing edge, rear = opposite edge
  // side1 = left (West = -X), side2 = right (East = +X)
  const frontInset = setbacks.front;
  const rearInset = setbacks.rear;
  const side1Inset = setbacks.side1;
  const side2Inset = setbacks.side2;

  if (!showSetbacks && !showBuildableZone) return null;

  return (
    <group position={[centerX, 0.08, centerZ]}>
      {showSetbacks && (
        <>
          {/* Front setback - at road-facing edge, extending inward */}
          <mesh position={
            facing === "south" ? [0, 0, plotHeight / 2 - frontInset / 2] :  // South = +Z
            facing === "north" ? [0, 0, -plotHeight / 2 + frontInset / 2] : // North = -Z
            facing === "west" ? [-plotWidth / 2 + frontInset / 2, 0, 0] :   // West = -X
            [plotWidth / 2 - frontInset / 2, 0, 0]                          // East = +X
          }>
            <planeGeometry args={[
              facing === "north" || facing === "south" ? plotWidth : frontInset,
              facing === "north" || facing === "south" ? frontInset : plotHeight
            ]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.15} side={THREE.DoubleSide} />
          </mesh>
          {/* Rear setback - opposite to front */}
          <mesh position={
            facing === "south" ? [0, 0, -plotHeight / 2 + rearInset / 2] :
            facing === "north" ? [0, 0, plotHeight / 2 - rearInset / 2] :
            facing === "west" ? [plotWidth / 2 - rearInset / 2, 0, 0] :
            [-plotWidth / 2 + rearInset / 2, 0, 0]
          }>
            <planeGeometry args={[
              facing === "north" || facing === "south" ? plotWidth : rearInset,
              facing === "north" || facing === "south" ? rearInset : plotHeight
            ]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.15} side={THREE.DoubleSide} />
          </mesh>
          {/* Side1 setback (left/West = -X) */}
          <mesh position={[-plotWidth / 2 + side1Inset / 2, 0, 0]}>
            <planeGeometry args={[side1Inset, plotHeight]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.12} side={THREE.DoubleSide} />
          </mesh>
          {/* Side2 setback (right/East = +X) */}
          <mesh position={[plotWidth / 2 - side2Inset / 2, 0, 0]}>
            <planeGeometry args={[side2Inset, plotHeight]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.12} side={THREE.DoubleSide} />
          </mesh>
        </>
      )}

      {showBuildableZone && envelope.width > 0 && envelope.height > 0 && (
        // envelope.y is 2D North edge, envelope.y + envelope.height is 2D South edge
        // 3D centerZ = -(2D centerY) = -(envelope.y + envelope.height/2)
        <group position={[envelope.x - centerX, 0.05, -(envelope.y + envelope.height / 2) - centerZ]}>
          <mesh>
            <planeGeometry args={[envelope.width, envelope.height]} />
            <meshBasicMaterial color="#059669" transparent opacity={0.08} side={THREE.DoubleSide} />
          </mesh>
          <lineSegments>
            <edgesGeometry>
              <planeGeometry args={[envelope.width, envelope.height]} />
            </edgesGeometry>
            <lineBasicMaterial color="#059669" linewidth={3} transparent opacity={0.9} />
          </lineSegments>
        </group>
      )}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Cardinal Directions & Room Labels
// ─────────────────────────────────────────────────────────────────────────────

function GroundCompass({ box, cameraDirection }: { box: { minX: number; minY: number; maxX: number; maxY: number }; cameraDirection: THREE.Vector3 | React.MutableRefObject<THREE.Vector3> }) {
  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = -(box.minY + box.maxY) / 2;
  const plotWidth = box.maxX - box.minX;
  const plotHeight = box.maxY - box.minY;
  const radius = Math.max(plotWidth, plotHeight) / 2 + COMPASS_RADIUS_OFFSET;

  // Contract: North=-Z, South=+Z, East=+X, West=-X
  // Angle convention (cos/sin): 0 = +X (East), PI/2 = +Z (South), PI = -X (West), -PI/2 = -Z (North)
  const directions = [
    { label: "N", angle: -Math.PI / 2, isNorth: true },      // -Z = North
    { label: "E", angle: 0, isNorth: false },                // +X = East
    { label: "S", angle: Math.PI / 2, isNorth: false },      // +Z = South
    { label: "W", angle: Math.PI, isNorth: false },          // -X = West
  ];

  return (
    <group position={[centerX, 0, centerZ]}>
      {/* Compass base circle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[radius - 0.6, radius + 0.6, 32]} />
        <meshStandardMaterial
          color="#1a1a2e"
          roughness={0.4}
          metalness={0.3}
          transparent
          opacity={0.15}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Cardinal direction markers on the ground */}
      {directions.map((dir) => {
        const isNorth = dir.isNorth;
        const x = Math.cos(dir.angle) * radius;
        const z = Math.sin(dir.angle) * radius;
        return (
          <group key={dir.label} position={[x, 0, z]}>
            {/* 3D directional marker - bold triangular prism */}
            <mesh position={[0, COMPASS_MARKER_SIZE / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[COMPASS_MARKER_SIZE, COMPASS_MARKER_SIZE, COMPASS_MARKER_SIZE]} />
              <meshStandardMaterial {...(isNorth ? MATERIALS.compassMarkerNorth : MATERIALS.compassMarker)} />
            </mesh>
            {/* Direction label */}
            <Html
              position={[0, COMPASS_LABEL_HEIGHT, 0]}
              style={{
                fontSize: "16px",
                fontWeight: isNorth ? "800" : "700",
                color: isNorth ? "#c0392b" : "#1a1a2e",
                whiteSpace: "nowrap",
                textShadow: "0 0 8px rgba(255,255,255,0.95)",
                transform: "translate(-50%, -50%)",
                pointerEvents: "none",
              }}
            >
              {dir.label}
            </Html>
          </group>
        );
      })}
    </group>
  );
}

function CompassHUD({ cameraDirection, cameraMode }: { cameraDirection: THREE.Vector3 | React.MutableRefObject<THREE.Vector3>; cameraMode: "dollhouse" | "walkthrough" }) {
  const dir = 'current' in cameraDirection ? cameraDirection.current : cameraDirection;
  // Calculate camera heading in degrees (0 = North, 90 = East, etc.)
  // Contract: North=-Z, South=+Z, East=+X, West=-X
  // Bearing: atan2(dir.x, -dir.z) → 0°=North(-Z), 90°=East(+X), 180°=South(+Z), 270°=West(-X)
  const heading = Math.atan2(dir.x, -dir.z) * (180 / Math.PI);
  const normalizedHeading = (heading + 360) % 360;

  const cardinals = [
    { label: "N", angle: 0 },
    { label: "NE", angle: 45 },
    { label: "E", angle: 90 },
    { label: "SE", angle: 135 },
    { label: "S", angle: 180 },
    { label: "SW", angle: 225 },
    { label: "W", angle: 270 },
    { label: "NW", angle: 315 },
  ];

  // Find closest cardinal direction
  let closest = cardinals[0];
  let minDiff = 360;
  for (const c of cardinals) {
    const diff = Math.abs(((normalizedHeading - c.angle + 180) % 360) - 180);
    if (diff < minDiff) {
      minDiff = diff;
      closest = c;
    }
  }

  if (cameraMode !== "walkthrough") return null;

  return (
    <Html
      position={[0, 0, 0]}
      transform={false}
      style={{
        position: "fixed",
        top: "20px",
        right: "20px",
        zIndex: 100,
        pointerEvents: "none",
        width: "160px",
        height: "160px",
      }}
    >
      <div style={{
        width: "140px",
        height: "140px",
        borderRadius: "50%",
        background: "rgba(255, 255, 255, 0.95)",
        border: "2px solid rgba(26, 26, 46, 0.3)",
        boxShadow: "0 4px 24px rgba(0, 0, 0, 0.15)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backdropFilter: "blur(8px)",
        overflow: "hidden",
      }}>
        {/* Rotating compass rose */}
        <div style={{
          width: "130px",
          height: "130px",
          position: "relative",
          transform: `rotate(${-normalizedHeading}deg)`,
          transition: "transform 0.1s ease-out",
        }}>
          {/* Cardinal marks */}
          {cardinals.map((c, i) => {
            const isMain = i % 2 === 0;
            const angleRad = (c.angle * Math.PI) / 180;
            const radius = 55;
            const x = Math.sin(angleRad) * radius;
            const y = -Math.cos(angleRad) * radius;
            return (
              <div
                key={c.label}
                style={{
                  position: "absolute",
                  left: `calc(50% + ${x}px)`,
                  top: `calc(50% + ${y}px)`,
                  transform: "translate(-50%, -50%)",
                  fontSize: isMain ? "13px" : "10px",
                  fontWeight: isMain ? "700" : "500",
                  color: c.label === "N" ? "#c0392b" : "#2d2d2d",
                  textShadow: "0 0 4px rgba(255,255,255,0.9)",
                  whiteSpace: "nowrap",
                  pointerEvents: "none",
                }}
              >
                {c.label}
              </div>
            );
          })}
          {/* Center dot */}
          <div style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: "8px",
            height: "8px",
            borderRadius: "50%",
            background: "#c0392b",
            boxShadow: "0 0 6px rgba(192, 57, 43, 0.6)",
          }} />
        </div>

        {/* Heading info */}
        <div style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "2px",
          marginTop: "8px",
          paddingTop: "8px",
          borderTop: "1px solid rgba(26, 26, 46, 0.15)",
          width: "100%",
        }}>
          <div style={{
            fontSize: "11px",
            fontWeight: "600",
            color: "#6b6b6b",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}>
            FACING
          </div>
          <div style={{
            fontSize: "18px",
            fontWeight: "800",
            color: "#1a1a2e",
            fontFamily: "'SF Mono', 'Monaco', monospace",
          }}>
            {closest.label}
          </div>
          <div style={{
            fontSize: "10px",
            color: "#999",
            fontFamily: "'SF Mono', 'Monaco', monospace",
          }}>
            {Math.round(normalizedHeading)}°
          </div>
        </div>
      </div>
    </Html>
  );
}

function RoomLabels({
  rooms,
  floorIndex,
  showLabels,
  cameraMode,
  displayUnit,
}: {
  rooms: Room[];
  floorIndex: number;
  showLabels: boolean;
  cameraMode: "dollhouse" | "walkthrough";
  displayUnit: DisplayUnit;
}) {
  // In dollhouse mode: labels at ceiling height, smaller, top-down readable
  // In walkthrough mode: labels at eye level, larger, billboard-style
  const baseY = floorIndex * FLOOR_HEIGHT + SLAB_THICKNESS + PLINTH_HEIGHT;
  const dollhouseY = baseY + FLOOR_HEIGHT + 0.3; // Above ceiling
  const walkthroughY = baseY + EYE_HEIGHT - 0.2; // At eye level, slightly below

  const labelStyle = showLabels ? {} : { display: "none" };

  return (
    <group>
      {rooms.map((room) => {
        const dims = formatRoomDimensions(room, displayUnit);
        // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
        const centerX = room.x + room.width / 2;
        const centerZ = -(room.y + room.height / 2);

        if (cameraMode === "dollhouse") {
          return (
            <Html
              key={room.id}
              position={[centerX, dollhouseY, centerZ]}
              rotation={[-Math.PI / 2, 0, 0]} // Face up for top-down view
              style={{
                fontSize: "10px",
                fontWeight: 600,
                color: "#1a1a2e",
                whiteSpace: "nowrap",
                textAlign: "center",
                textShadow: "0 0 8px rgba(255,255,255,0.98)",
                pointerEvents: "none",
                transform: "translate(-50%, -50%)",
                maxWidth: `${Math.max(room.width, room.height) * 70}px`,
                overflow: "hidden",
                textOverflow: "ellipsis",
                lineHeight: "1.3",
                opacity: 0.95,
                ...labelStyle,
              }}
            >
              <div style={{ fontWeight: "700", fontSize: "11px" }}>{room.name}</div>
              <div style={{ fontSize: "9px", color: "#4a4a4a", fontWeight: "500", marginTop: "1px" }}>{dims}</div>
            </Html>
          );
        }

        // Walkthrough mode - billboard that faces camera
        return (
          <Html
            key={room.id}
            position={[centerX, walkthroughY, centerZ]}
            style={{
              fontSize: "13px",
              fontWeight: 600,
              color: "#1a1a2e",
              whiteSpace: "nowrap",
              textAlign: "center",
              textShadow: "0 0 10px rgba(255,255,255,0.98)",
              pointerEvents: "none",
              transform: "translate(-50%, -50%)",
              maxWidth: "220px",
              opacity: 0.95,
              background: "rgba(255, 255, 255, 0.85)",
              padding: "4px 10px",
              borderRadius: "6px",
              border: "1px solid rgba(26, 26, 46, 0.15)",
              boxShadow: "0 2px 12px rgba(0, 0, 0, 0.08)",
              backdropFilter: "blur(4px)",
              ...labelStyle,
            }}
          >
            <div style={{ fontWeight: "700", fontSize: "14px" }}>{room.name}</div>
            <div style={{ fontSize: "11px", color: "#5a5a5a", fontWeight: "500", marginTop: "2px" }}>{dims}</div>
          </Html>
        );
      })}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Building Components
// ─────────────────────────────────────────────────────────────────────────────

function RoomFloorSlab({ room, floorIndex, isSelected }: {
  room: Room;
  floorIndex: number;
  isSelected: boolean;
}) {
  const y = floorIndex * FLOOR_HEIGHT + PLINTH_HEIGHT;
  const finish = getFloorFinish(room.kind);

  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const centerX = room.x + room.width / 2;
  const centerZ = -(room.y + room.height / 2);

  return (
    <group position={[centerX, y + SLAB_THICKNESS / 2, centerZ]}>
      <mesh receiveShadow castShadow>
        <boxGeometry args={[room.width, SLAB_THICKNESS, room.height]} />
        <meshStandardMaterial
          color={isSelected ? MATERIALS.selection.color : finish.color}
          roughness={isSelected ? MATERIALS.selection.roughness : finish.roughness}
          metalness={isSelected ? MATERIALS.selection.metalness : finish.metalness}
        />
      </mesh>

      {/* Balcony/terrace railing hint */}
      {(room.kind === "balcony" || room.kind === "terrace") && (
        <group position={[0, SLAB_THICKNESS / 2 + 0.01, 0]}>
          <mesh receiveShadow>
            <planeGeometry args={[room.width, room.height]} />
            <meshStandardMaterial color="#e0e0e0" transparent opacity={0.15} side={THREE.DoubleSide} />
          </mesh>
          {/* Railing posts */}
          {Array.from({ length: Math.max(2, Math.floor(room.width / 1.5)) }).map((_, i) => (
            <mesh key={`rail-${i}`} castShadow receiveShadow position={[
              -room.width / 2 + (i + 0.5) * (room.width / Math.max(2, Math.floor(room.width / 1.5))),
              0.55,
              -room.height / 2
            ]}>
              <cylinderGeometry args={[0.04, 0.04, 1.1]} />
              <meshStandardMaterial color="#888888" roughness={0.5} metalness={0.3} />
            </mesh>
          ))}
          {Array.from({ length: Math.max(2, Math.floor(room.width / 1.5)) }).map((_, i) => (
            <mesh key={`rail-${i}-inner`} castShadow receiveShadow position={[
              -room.width / 2 + (i + 0.5) * (room.width / Math.max(2, Math.floor(room.width / 1.5))),
              0.55,
              room.height / 2
            ]}>
              <cylinderGeometry args={[0.04, 0.04, 1.1]} />
              <meshStandardMaterial color="#888888" roughness={0.5} metalness={0.3} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

function WallWithOpenings({
  wall,
  wallRooms,
  floorIndex,
  openings,
  rooms,
}: {
  wall: Wall;
  wallRooms: { room: Room; side: "south" | "east" | "north" | "west" }[];
  floorIndex: number;
  openings: Opening[];
  rooms: Room[];
}) {
  const y = floorIndex * FLOOR_HEIGHT + PLINTH_HEIGHT;
  const bounds = wallBounds(wall);
  const isHorizontal = Math.abs(wall.start.y - wall.end.y) < 1e-4;
  const wallLength = isHorizontal ? bounds.width : bounds.height;
  const thickness = wall.thicknessM;
  const isExternal = wall.kind === "external";

  // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
  const boundsCenterX = bounds.x + bounds.width / 2;
  const boundsCenterZ = -(bounds.y + bounds.height / 2);

  const wallOpenings = openings.filter((opening) => {
    const room = rooms.find((r) => r.id === opening.roomId);
    if (!room) return false;
    const roomWalls = wallRooms.filter((wr) => wr.room.id === room.id);
    return roomWalls.some((rw) => {
      const frame = edgeFrame(room, opening.edge);
      const mid = { x: frame.origin.x + frame.along.x * frame.length / 2, y: frame.origin.y + frame.along.y * frame.length / 2 };
      const wallMid = { x: (wall.start.x + wall.end.x) / 2, y: (wall.start.y + wall.end.y) / 2 };
      return Math.hypot(mid.x - wallMid.x, mid.y - wallMid.y) < 0.2;
    });
  });

  if (wallOpenings.length === 0) {
    return (
      <group>
        <mesh
          position={[
            boundsCenterX,
            y + FLOOR_HEIGHT / 2 + SLAB_THICKNESS,
            boundsCenterZ,
          ]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[bounds.width, FLOOR_HEIGHT, bounds.height]} />
          <meshStandardMaterial
            color={isExternal ? MATERIALS.extWall.color : MATERIALS.intWall.color}
            roughness={isExternal ? MATERIALS.extWall.roughness : MATERIALS.intWall.roughness}
            metalness={isExternal ? MATERIALS.extWall.metalness : MATERIALS.intWall.metalness}
          />
        </mesh>
        {/* Top cap for external walls - dark charcoal for cutaway readability */}
        {isExternal && (
          <mesh
            position={[
              boundsCenterX,
              y + FLOOR_HEIGHT + SLAB_THICKNESS,
              boundsCenterZ,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[bounds.width + 0.04, 0.08, bounds.height + 0.04]} />
            <meshStandardMaterial {...MATERIALS.extWallCap} />
          </mesh>
        )}
      </group>
    );
  }

  const segments: { start: number; end: number; type: "wall" | "door" | "window"; opening?: Opening }[] = [];
  let currentPos = 0;

  const sortedOpenings = [...wallOpenings].sort((a, b) => {
    const roomA = rooms.find((r) => r.id === a.roomId)!;
    const roomB = rooms.find((r) => r.id === b.roomId)!;
    const frameA = edgeFrame(roomA, a.edge);
    const frameB = edgeFrame(roomB, b.edge);
    const offsetA = frameA.edge === "bottom" || frameA.edge === "top" ? a.offsetMeters : a.offsetMeters;
    const offsetB = frameB.edge === "bottom" || frameB.edge === "top" ? b.offsetMeters : b.offsetMeters;
    return offsetA - offsetB;
  });

  for (const opening of sortedOpenings) {
    const room = rooms.find((r) => r.id === opening.roomId)!;
    const frame = edgeFrame(room, opening.edge);
    const offset = opening.offsetMeters;
    const width = opening.widthMeters;

    if (offset > currentPos) {
      segments.push({ start: currentPos, end: offset, type: "wall" });
    }
    segments.push({ start: offset, end: offset + width, type: opening.type, opening });
    currentPos = offset + width;
  }

  if (currentPos < wallLength) {
    segments.push({ start: currentPos, end: wallLength, type: "wall" });
  }

  return (
    <group>
      {segments.map((segment, index) => {
        const segmentStart = segment.start;
        const segmentEnd = segment.end;
        const segmentLength = segmentEnd - segmentStart;
        const segmentCenter = segmentStart + segmentLength / 2;

        let position: [number, number, number];
        let rotation: [number, number, number];
        let geometryArgs: [number, number, number];

        if (isHorizontal) {
          // 2D→3D: X stays X, Y (North) becomes -Z
          position = [
            bounds.x + segmentCenter,
            y + FLOOR_HEIGHT / 2 + SLAB_THICKNESS,
            -(bounds.y + bounds.height / 2),
          ];
          rotation = [0, 0, 0];
          geometryArgs = [segmentLength, FLOOR_HEIGHT, thickness];
        } else {
          // 2D→3D: X stays X, Y (North) becomes -Z
          position = [
            bounds.x + bounds.width / 2,
            y + FLOOR_HEIGHT / 2 + SLAB_THICKNESS,
            -(bounds.y + segmentCenter),
          ];
          rotation = [0, 0, 0];
          geometryArgs = [thickness, FLOOR_HEIGHT, segmentLength];
        }

        if (segment.type === "wall") {
          return (
            <group key={index}>
              <mesh position={position} rotation={rotation} castShadow receiveShadow>
                <boxGeometry args={geometryArgs} />
                <meshStandardMaterial
                  color={isExternal ? MATERIALS.extWall.color : MATERIALS.intWall.color}
                  roughness={isExternal ? MATERIALS.extWall.roughness : MATERIALS.intWall.roughness}
                  metalness={isExternal ? MATERIALS.extWall.metalness : MATERIALS.intWall.metalness}
                />
              </mesh>
              {isExternal && (
                <mesh
                  position={[position[0], y + FLOOR_HEIGHT + SLAB_THICKNESS, position[2]]}
                  rotation={rotation}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[geometryArgs[0] + 0.04, 0.08, geometryArgs[2] + 0.04]} />
                  <meshStandardMaterial {...MATERIALS.extWallCap} />
                </mesh>
              )}
            </group>
          );
        }

        const opening = segment.opening!;
        const room = rooms.find((r) => r.id === opening.roomId)!;
        const frame = edgeFrame(room, opening.edge);

        if (segment.type === "door") {
          const swingAngle = opening.swingDirection === "inward-left" || opening.swingDirection === "outward-left"
            ? Math.PI / 2 : -Math.PI / 2;

          return (
            <group key={index} position={position} rotation={rotation}>
              {/* Door frame */}
              <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
                <boxGeometry args={[segmentLength, 2.1, thickness + 0.04]} />
                <meshStandardMaterial {...MATERIALS.doorFrame} />
              </mesh>
              {/* Door leaf - clamped to 2.1m height */}
              <mesh
                position={[0, 1.05, isExternal ? thickness / 2 + 0.02 : 0]}
                rotation={[0, opening.swingDirection?.includes("outward") ? Math.PI : 0, 0]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[segmentLength - 0.04, 2.1 - 0.04, 0.04]} />
                <meshStandardMaterial {...MATERIALS.doorLeaf} />
              </mesh>
              {/* Hinges */}
              <mesh position={[segmentLength / 2 - 0.05, 1.05, thickness / 2 + 0.05]} castShadow receiveShadow>
                <cylinderGeometry args={[0.03, 0.03, 0.08]} />
                <meshStandardMaterial color="#c0a060" roughness={0.4} metalness={0.6} />
              </mesh>
              <mesh position={[-segmentLength / 2 + 0.05, 1.05, thickness / 2 + 0.05]} castShadow receiveShadow>
                <cylinderGeometry args={[0.03, 0.03, 0.08]} />
                <meshStandardMaterial color="#c0a060" roughness={0.4} metalness={0.6} />
              </mesh>
            </group>
          );
        }

        // Window
        return (
          <group key={index} position={position} rotation={rotation}>
            {/* Window frame - bottom */}
            <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
              <boxGeometry args={[segmentLength, 0.9, thickness + 0.04]} />
              <meshStandardMaterial {...MATERIALS.windowFrame} />
            </mesh>
            {/* Window frame - top */}
            <mesh position={[0, 2.55, 0]} castShadow receiveShadow>
              <boxGeometry args={[segmentLength, 0.9, thickness + 0.04]} />
              <meshStandardMaterial {...MATERIALS.windowFrame} />
            </mesh>
            {/* Window frame - sides */}
            <mesh position={[segmentLength / 2 + 0.02, 1.5, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.04, 1.2 + 0.04, thickness + 0.04]} />
              <meshStandardMaterial {...MATERIALS.windowFrame} />
            </mesh>
            <mesh position={[-segmentLength / 2 - 0.02, 1.5, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.04, 1.2 + 0.04, thickness + 0.04]} />
              <meshStandardMaterial {...MATERIALS.windowFrame} />
            </mesh>
            {/* Glazing */}
            <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
              <boxGeometry args={[segmentLength + 0.02, 1.2, 0.02]} />
              <meshPhysicalMaterial
                {...MATERIALS.glazing}
                transparent
                opacity={0.15}
                side={THREE.DoubleSide}
              />
            </mesh>
            {/* Sill */}
            <mesh position={[0, 0.45, thickness / 2 + 0.02]} castShadow receiveShadow>
              <boxGeometry args={[segmentLength + 0.06, 0.1, 0.08]} />
              <meshStandardMaterial {...MATERIALS.windowFrame} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function FloorGroup({ floor, floorIndex, selectedRoomId, showAllFloors, showRoomLabels, cameraMode, displayUnit }: {
  floor: Floor;
  floorIndex: number;
  selectedRoomId: string | null;
  showAllFloors: boolean;
  showRoomLabels: boolean;
  cameraMode: "dollhouse" | "walkthrough";
  displayUnit: DisplayUnit;
}) {
  const walls = useMemo(() => resolveWalls(floor.rooms, floor.walls), [floor.rooms, floor.walls]);

  return (
    <group>
      {floor.rooms.map((room) => (
        <RoomFloorSlab
          key={room.id}
          room={room}
          floorIndex={floorIndex}
          isSelected={room.id === selectedRoomId}
        />
      ))}

      {walls.map((wall) => {
        const wallRooms = wallsOnRoom(wall, floor.rooms);
        if (wallRooms.length === 0) return null;
        return (
          <WallWithOpenings
            key={wall.id}
            wall={wall}
            wallRooms={wallRooms}
            floorIndex={floorIndex}
            openings={floor.openings}
            rooms={floor.rooms}
          />
        );
      })}

      <RoomLabels rooms={floor.rooms} floorIndex={floorIndex} showLabels={showRoomLabels} cameraMode={cameraMode} displayUnit={displayUnit} />
    </group>
  );
}

function Building3D({
  floors,
  activeFloorId,
  selectedRoomId,
  plot,
  compliance,
  displayUnit,
  showAllFloors,
  activeFloorIndex,
  showSetbacks,
  showBuildableZone,
  showRoomLabels,
  facing,
  cameraMode,
  cameraDirectionRef
}: {
  floors: Floor[];
  activeFloorId: string;
  selectedRoomId: string | null;
  plot: { boundary: readonly Point[]; frontEdgeIndex: number; abuttingRoadWidthM: number };
  compliance: { setbacks: { front: number; rear: number; side1: number; side2: number }; buildableEnvelope: { x: number; y: number; width: number; height: number } };
  displayUnit: DisplayUnit;
  showAllFloors: boolean;
  activeFloorIndex: number;
  showSetbacks: boolean;
  showBuildableZone: boolean;
  showRoomLabels: boolean;
  facing: PlotSide;
  cameraMode: "dollhouse" | "walkthrough";
  cameraDirectionRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const box = useMemo(() => boundingBox(plot.boundary), [plot.boundary]);
  const floorsToShow = showAllFloors ? floors : floors.slice(activeFloorIndex, activeFloorIndex + 1);

  return (
    <group>
      {box && plot.abuttingRoadWidthM > 0 && (
        <>
          <RoadWithContext
            plot={plot}
            facing={facing}
            roadWidthM={plot.abuttingRoadWidthM}
            displayUnit={displayUnit}
          />
          <PlotWithBoundary
            plot={plot}
            facing={facing}
            setbacks={compliance.setbacks}
          />
        </>
      )}
      {box && (
        <SetbackZones
          box={box}
          facing={facing}
          setbacks={compliance.setbacks}
          envelope={compliance.buildableEnvelope}
          showSetbacks={showSetbacks}
          showBuildableZone={showBuildableZone}
        />
      )}
      {box && (
        <BuildingPlinth
          floors={floors}
          plot={plot}
          facing={facing}
          compliance={compliance}
        />
      )}
      {box && (
        <>
          <GroundCompass box={box} cameraDirection={cameraDirectionRef} />
          <CompassHUD cameraDirection={cameraDirectionRef} cameraMode={cameraMode} />
        </>
      )}

      {floorsToShow.map((floor, index) => {
        const actualFloorIndex = showAllFloors ? index : activeFloorIndex;
        return (
          <FloorGroup
            key={floor.id}
            floor={floor}
            floorIndex={actualFloorIndex}
            selectedRoomId={selectedRoomId}
            showAllFloors={showAllFloors}
            showRoomLabels={showRoomLabels}
            cameraMode={cameraMode}
            displayUnit={displayUnit}
          />
        );
      })}
    </group>
  );
}

function wallsOnRoom(
  wall: Wall,
  rooms: Room[]
): { room: Room; side: "south" | "east" | "north" | "west" }[] {
  const results: { room: Room; side: "south" | "east" | "north" | "west" }[] = [];
  const midX = (wall.start.x + wall.end.x) / 2;
  const midY = (wall.start.y + wall.end.y) / 2;
  const isHorizontal = Math.abs(wall.start.y - wall.end.y) < 1e-4;

  for (const room of rooms) {
    const x1 = room.x + room.width;
    const y1 = room.y + room.height;
    const onX = midX >= room.x - 1e-4 && midX <= x1 + 1e-4;
    const onY = midY >= room.y - 1e-4 && midY <= y1 + 1e-4;

    if (isHorizontal) {
      if (onX && Math.abs(midY - room.y) <= 1e-4) results.push({ room, side: "south" });
      if (onX && Math.abs(midY - y1) <= 1e-4) results.push({ room, side: "north" });
    } else {
      if (onY && Math.abs(midX - room.x) <= 1e-4) results.push({ room, side: "west" });
      if (onY && Math.abs(midX - x1) <= 1e-4) results.push({ room, side: "east" });
    }
  }
  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// Crosshair Component
// ─────────────────────────────────────────────────────────────────────────────

function Crosshair({ visible = true }: { visible?: boolean }) {
  return (
    <Html
      position={[0, 0, 0]}
      transform={false}
      style={{
        position: "fixed",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        pointerEvents: "none",
        zIndex: 1000,
        width: "24px",
        height: "24px",
        display: visible ? "block" : "none",
      }}
    >
      <div style={{
        position: "relative",
        width: "24px",
        height: "24px",
      }}>
        {/* Outer circle */}
        <div style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "16px",
          height: "16px",
          border: "2px solid rgba(255,255,255,0.9)",
          borderRadius: "50%",
          boxShadow: "0 0 4px rgba(0,0,0,0.5)",
        }} />
        {/* Center dot */}
        <div style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "3px",
          height: "3px",
          background: "rgba(255,255,255,0.95)",
          borderRadius: "50%",
          boxShadow: "0 0 2px rgba(0,0,0,0.8)",
        }} />
        {/* Gap lines */}
        <div style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "1px",
          height: "6px",
          background: "rgba(255,255,255,0.9)",
          boxShadow: "0 0 2px rgba(0,0,0,0.5)",
        }} />
        <div style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "6px",
          height: "1px",
          background: "rgba(255,255,255,0.9)",
          boxShadow: "0 0 2px rgba(0,0,0,0.5)",
        }} />
      </div>
    </Html>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// First-Person Controls (Game-like with useFrame)
// ─────────────────────────────────────────────────────────────────────────────

function FirstPersonControls({
  cameraRef,
  enabled,
  walkSpeed = WALK_SPEED,
  sprintSpeed = SPRINT_SPEED,
  onLocationChange,
  onFacingChange,
  activeFloorIndex,
  floors,
  compliance,
  plot,
  facing,
  cameraDirectionRef
}: {
  cameraRef: React.RefObject<THREE.PerspectiveCamera | null>;
  enabled: boolean;
  walkSpeed: number;
  sprintSpeed: number;
  onLocationChange: (location: string) => void;
  onFacingChange: (facing: string) => void;
  activeFloorIndex: number;
  floors: Floor[];
  compliance: { setbacks: { front: number; rear: number; side1: number; side2: number }; buildableEnvelope: { x: number; y: number; width: number; height: number } };
  plot: { boundary: readonly Point[]; frontEdgeIndex: number; abuttingRoadWidthM: number };
  facing: PlotSide;
  cameraDirectionRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const keysRef = useRef<Record<string, boolean>>({});
  const mouseRef = useRef({ x: 0, y: 0, down: false });
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const velocityRef = useRef(new THREE.Vector3());
  const prevTimeRef = useRef(0);
  const isPointerLockedRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Get collision objects (external walls)
  const getCollisionObjects = useCallback(() => {
    if (!floors[activeFloorIndex]) return [];
    const walls = resolveWalls(floors[activeFloorIndex].rooms, floors[activeFloorIndex].walls);
    return walls
      .filter(w => w.kind === "external")
      .map(w => {
        const bounds = wallBounds(w);
        // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
        const centerX = bounds.x + bounds.width / 2;
        const centerZ = -(bounds.y + bounds.height / 2);
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(bounds.width, FLOOR_HEIGHT, bounds.height),
          new THREE.MeshBasicMaterial()
        );
        mesh.position.set(
          centerX,
          activeFloorIndex * FLOOR_HEIGHT + PLINTH_HEIGHT + FLOOR_HEIGHT / 2 + SLAB_THICKNESS,
          centerZ
        );
        mesh.updateMatrixWorld(true);
        return mesh;
      });
  }, [floors, activeFloorIndex]);

  // Determine current location based on camera position
  const updateLocation = useCallback((camera: THREE.PerspectiveCamera) => {
    const box = boundingBox(plot.boundary);
    if (!box) return;

    // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
    const centerX = (box.minX + box.maxX) / 2;
    const centerZ = -(box.minY + box.maxY) / 2;
    const plotWidth = box.maxX - box.minX;
    const plotHeight = box.maxY - box.minY;
    const frontInset = compliance.setbacks.front;
    const rearInset = compliance.setbacks.rear;
    const side1Inset = compliance.setbacks.side1;
    const side2Inset = compliance.setbacks.side2;
    const roadWidth = plot.abuttingRoadWidthM || 6;

    const x = camera.position.x;
    const z = camera.position.z;

    // Contract: North=-Z, South=+Z, East=+X, West=-X
    // Plot bounds: X in [centerX - plotWidth/2, centerX + plotWidth/2]
    //             Z in [centerZ - plotHeight/2, centerZ + plotHeight/2]
    const minX = centerX - plotWidth / 2;
    const maxX = centerX + plotWidth / 2;
    const minZ = centerZ - plotHeight / 2;
    const maxZ = centerZ + plotHeight / 2;

    // Check if on road (outside plot bounds on the facing side)
    let onRoad = false;
    if (facing === "south" && z > maxZ + frontInset + roadWidth / 2) onRoad = true;      // South = +Z
    if (facing === "north" && z < minZ - frontInset - roadWidth / 2) onRoad = true;      // North = -Z
    if (facing === "west" && x < minX - frontInset - roadWidth / 2) onRoad = true;       // West = -X
    if (facing === "east" && x > maxX + frontInset + roadWidth / 2) onRoad = true;       // East = +X

    if (onRoad) {
      onLocationChange("On Road");
      return;
    }

    // Check if in front setback zone (between plot edge and frontInset)
    let inFrontSetback = false;
    if (facing === "south" && z > maxZ && z <= maxZ + frontInset) inFrontSetback = true;
    if (facing === "north" && z < minZ && z >= minZ - frontInset) inFrontSetback = true;
    if (facing === "west" && x < minX && x >= minX - frontInset) inFrontSetback = true;
    if (facing === "east" && x > maxX && x <= maxX + frontInset) inFrontSetback = true;

    if (inFrontSetback) {
      onLocationChange("Front Setback");
      return;
    }

    // Check if in rear setback zone (opposite edge)
    let inRearSetback = false;
    if (facing === "south" && z < minZ && z >= minZ - rearInset) inRearSetback = true;
    if (facing === "north" && z > maxZ && z <= maxZ + rearInset) inRearSetback = true;
    if (facing === "west" && x > maxX && x <= maxX + rearInset) inRearSetback = true;
    if (facing === "east" && x < minX && x >= minX - rearInset) inRearSetback = true;

    if (inRearSetback) {
      onLocationChange("Rear Setback");
      return;
    }

    // Check if in side setbacks
    // Side1 = West (-X), Side2 = East (+X)
    const inSide1Setback = x < minX && x >= minX - side1Inset;
    const inSide2Setback = x > maxX && x <= maxX + side2Inset;

    if (inSide1Setback || inSide2Setback) {
      onLocationChange("Side Setback");
      return;
    }

    // Check which room we're in (rooms use x,y as SW corner = (x, y) = (East, South))
    // Room: x in [room.x, room.x + room.width], 3D Z in [-(room.y + room.height), -room.y]
    const currentFloor = floors[activeFloorIndex];
    if (currentFloor) {
      for (const room of currentFloor.rooms) {
        const roomMinZ = -(room.y + room.height); // South edge (larger Z)
        const roomMaxZ = -room.y;                // North edge (smaller Z)
        if (x >= room.x && x <= room.x + room.width &&
            z >= roomMinZ && z <= roomMaxZ) {
          onLocationChange(room.name);
          return;
        }
      }
    }

    // Inside plot but not in a room
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      onLocationChange("Building Interior");
      return;
    }

    // Outside plot but not on road
    onLocationChange("Outside Plot");
  }, [compliance, plot, facing, floors, activeFloorIndex]);

  // Update facing direction
  const updateFacing = useCallback((camera: THREE.PerspectiveCamera) => {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();

    // Contract: North=-Z, South=+Z, East=+X, West=-X
    // Bearing: atan2(dir.x, -dir.z) → 0°=North(-Z), 90°=East(+X), 180°=South(+Z), 270°=West(-X)
    const angle = Math.atan2(dir.x, -dir.z) * (180 / Math.PI);
    const normalized = (angle + 360) % 360;

    let facingStr = "North";
    if (normalized >= 22.5 && normalized < 67.5) facingStr = "NE";
    else if (normalized >= 67.5 && normalized < 112.5) facingStr = "East";
    else if (normalized >= 112.5 && normalized < 157.5) facingStr = "SE";
    else if (normalized >= 157.5 && normalized < 202.5) facingStr = "South";
    else if (normalized >= 202.5 && normalized < 247.5) facingStr = "SW";
    else if (normalized >= 247.5 && normalized < 292.5) facingStr = "West";
    else if (normalized >= 292.5 && normalized < 337.5) facingStr = "NW";

    onFacingChange(facingStr);
  }, []);

  // Handle keyboard input
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [enabled]);

  // Handle mouse events for fallback click-and-drag look
  useEffect(() => {
    if (!enabled) return;

    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    if (!canvas) return;

    canvasRef.current = canvas;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) { // Left click
        mouseRef.current.down = true;
        mouseRef.current.x = e.clientX;
        mouseRef.current.y = e.clientY;
        canvas.style.cursor = "grabbing";
      }
    };

    const onMouseUp = () => {
      mouseRef.current.down = false;
      canvas.style.cursor = "grab";
    };

    const onMouseMove = (e: MouseEvent) => {
      if (mouseRef.current.down && !isPointerLockedRef.current) {
        const deltaX = e.clientX - mouseRef.current.x;
        const deltaY = e.clientY - mouseRef.current.y;
        mouseRef.current.x = e.clientX;
        mouseRef.current.y = e.clientY;

        yawRef.current -= deltaX * MOUSE_SENSITIVITY;
        pitchRef.current = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, pitchRef.current - deltaY * MOUSE_SENSITIVITY));
      }
    };

    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);

    return () => {
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, [enabled]);

  // Pointer lock event handlers
  useEffect(() => {
    if (!enabled) return;

    const onPointerLockChange = () => {
      isPointerLockedRef.current = document.pointerLockElement === canvasRef.current;
    };

    document.addEventListener("pointerlockchange", onPointerLockChange);
    return () => document.removeEventListener("pointerlockchange", onPointerLockChange);
  }, [enabled]);

  // Use frame for smooth frame-rate-independent movement
  useFrame((state, delta) => {
    if (!enabled || !cameraRef.current) return;

    const camera = cameraRef.current;

    // Update camera rotation from yaw/pitch (for fallback mouse look)
    if (!isPointerLockedRef.current) {
      const euler = new THREE.Euler(pitchRef.current, yawRef.current, 0, "YXZ");
      camera.quaternion.setFromEuler(euler);
    }

    // Movement input
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    direction.y = 0;
    direction.normalize();

    const right = new THREE.Vector3();
    right.crossVectors(direction, new THREE.Vector3(0, 1, 0));
    right.normalize();

    const input = new THREE.Vector3();

    if (keysRef.current["KeyW"] || keysRef.current["ArrowUp"]) input.add(direction);
    if (keysRef.current["KeyS"] || keysRef.current["ArrowDown"]) input.sub(direction);
    if (keysRef.current["KeyA"] || keysRef.current["ArrowLeft"]) input.sub(right);
    if (keysRef.current["KeyD"] || keysRef.current["ArrowRight"]) input.add(right);

    // Sprint with Shift
    const isSprinting = keysRef.current["ShiftLeft"] || keysRef.current["ShiftRight"];
    const currentSpeed = isSprinting ? sprintSpeed : walkSpeed;

    // Smooth acceleration
    const targetSpeed = input.length() > 0 ? currentSpeed : 0;
    const acceleration = input.length() > 0 ? 20 : 15;

    if (input.length() > 0) {
      input.normalize();
    }
    velocityRef.current.lerp(input.multiplyScalar(targetSpeed), acceleration * delta);

    if (velocityRef.current.length() > 0.01) {
      const move = velocityRef.current.clone().multiplyScalar(delta);

      // Collision detection
      const collisionObjects = getCollisionObjects();
      const raycaster = new THREE.Raycaster(
        camera.position.clone(),
        move.clone().normalize(),
        0,
        move.length() + 0.3
      );

      const intersects = raycaster.intersectObjects(collisionObjects, false);

      if (intersects.length === 0 || intersects[0].distance > move.length() + 0.3) {
        camera.position.add(move);
      } else if (intersects[0].face) {
        // Slide along wall
        const slideDir = new THREE.Vector3().crossVectors(
          intersects[0].face.normal,
          new THREE.Vector3(0, 1, 0)
        ).normalize();
        camera.position.add(slideDir.multiplyScalar(move.length() * 0.5));
        velocityRef.current.multiplyScalar(0.3);
      }

      // Maintain eye height relative to current floor
      const floorHeight = Math.floor((camera.position.y - PLINTH_HEIGHT) / FLOOR_HEIGHT) * FLOOR_HEIGHT + PLINTH_HEIGHT;
      camera.position.y = floorHeight + EYE_HEIGHT;
    }

    // Update camera direction ref for CompassHUD
    camera.getWorldDirection(cameraDirectionRef.current);
    cameraDirectionRef.current.y = 0;
    cameraDirectionRef.current.normalize();

    // Update location and facing
    updateLocation(camera);
    updateFacing(camera);
  });

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Viewer Component
// ─────────────────────────────────────────────────────────────────────────────

export function Floorplan3DViewer() {
  const floors = useFloorplanStore((state) => state.floors);
  const activeFloorId = useFloorplanStore((state) => state.activeFloorId);
  const plot = useFloorplanStore((state) => state.plot);
  const compliance = useFloorplanStore((state) => state.compliance);
  const displayUnit = useFloorplanStore((state) => state.displayUnit);
  const selectedRoomId = useFloorplanStore((state) => state.selectedRoomId);
  const setActiveFloor = useFloorplanStore((state) => state.setActiveFloor);

  const [viewerState, setViewerState] = useState<ViewerState>({
    activeFloorIndex: 0,
    showSetbacks: true,
    showBuildableZone: true,
    cameraMode: "dollhouse",
    walkSpeed: 2.5,
    showAllFloors: true,
    showRoomLabels: true,
    isPointerLocked: false,
    cameraPitch: 0,
    cameraYaw: 0,
    currentLocation: "On Road",
    currentFacing: "North",
  });

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<any>(null);
  const cameraDirectionRef = useRef(new THREE.Vector3(0, 0, -1));

  const activeFloorIndex = floors.findIndex((f) => f.id === activeFloorId);

  useEffect(() => {
    if (activeFloorIndex >= 0) {
      setViewerState((prev) => {
        if (prev.activeFloorIndex === activeFloorIndex) return prev;
        return { ...prev, activeFloorIndex };
      });
    }
  }, [activeFloorIndex]);

  const onFloorChange = (floorIndex: number) => {
    if (floorIndex >= 0 && floorIndex < floors.length) {
      setViewerState((prev) => ({ ...prev, activeFloorIndex: floorIndex }));
      setActiveFloor(floors[floorIndex].id);
    }
  };

  // Set up pointer lock controls for walkthrough mode
  useEffect(() => {
    if (!controlsRef.current) return;

    if (viewerState.cameraMode === "walkthrough") {
      controlsRef.current.connect();
      document.body.style.cursor = "none";
      document.body.style.userSelect = "none";
    } else {
      controlsRef.current.disconnect();
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }

    return () => {
      controlsRef.current?.disconnect();
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [viewerState.cameraMode]);

  const activeFloor = floors[viewerState.activeFloorIndex];
  const totalFloors = floors.length;

  const box = useMemo(() => boundingBox(plot.boundary), [plot.boundary]);

  // Calculate facing direction FIRST (needed by spawn position)
  const facing = useMemo(() => {
    if (!box) return "south";
    const normals: { x: number; y: number }[] = [];
    const { boundary } = plot;
    for (let i = 0; i < boundary.length; i++) {
      const a = boundary[i];
      const b = boundary[(i + 1) % boundary.length];
      // Outward normal for CCW polygon: (dy, -dx) = (b.y - a.y, a.x - b.x)
      // This gives: bottom edge → South, right edge → East, top edge → North, left edge → West
      normals.push({ x: (b.y - a.y), y: (a.x - b.x) });
    }
    const frontNormal = normals[plot.frontEdgeIndex];
    if (!frontNormal) return "south";
    if (Math.abs(frontNormal.x) > Math.abs(frontNormal.y)) {
      return frontNormal.x > 0 ? "east" : "west";
    }
    return frontNormal.y > 0 ? "north" : "south";
  }, [plot.boundary, plot.frontEdgeIndex]);

  // Calculate road-facing entrance position for walkthrough spawn
  const getWalkthroughSpawnPosition = useCallback((): { position: [number, number, number]; yaw: number } => {
    if (!box) return { position: [0, EYE_HEIGHT, 0], yaw: 0 };

    // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
    const centerX = (box.minX + box.maxX) / 2;
    const centerZ = -(box.minY + box.maxY) / 2;
    const plotWidth = box.maxX - box.minX;
    const plotHeight = box.maxY - box.minY;
    const roadWidth = plot.abuttingRoadWidthM || 6;
    const frontInset = compliance.setbacks.front;

    // Contract: North=-Z, South=+Z, East=+X, West=-X
    // Yaw convention: 0 = -Z (North), PI/2 = +X (East), PI = +Z (South), -PI/2 = -X (West)
    // Camera faces plot center from road
    let spawnX = centerX;
    let spawnZ = centerZ;
    let yaw = 0; // radians, 0 = looking toward -Z (North)

    if (facing === "south") {
      // Road at South (+Z), looking North (-Z) toward plot center
      spawnZ = centerZ + plotHeight / 2 + frontInset + roadWidth / 2 + 1.5;
      yaw = 0; // Looking -Z (North)
    } else if (facing === "north") {
      // Road at North (-Z), looking South (+Z)
      spawnZ = centerZ - plotHeight / 2 - frontInset - roadWidth / 2 - 1.5;
      yaw = Math.PI; // Looking +Z (South)
    } else if (facing === "west") {
      // Road at West (-X), looking East (+X)
      spawnX = centerX - plotWidth / 2 - frontInset - roadWidth / 2 - 1.5;
      yaw = -Math.PI / 2; // Looking +X (East)
    } else { // east
      // Road at East (+X), looking West (-X)
      spawnX = centerX + plotWidth / 2 + frontInset + roadWidth / 2 + 1.5;
      yaw = Math.PI / 2; // Looking -X (West)
    }

    const spawnY = PLINTH_HEIGHT + EYE_HEIGHT;
    return { position: [spawnX, spawnY, spawnZ], yaw };
  }, [box, plot, compliance, facing]);

  const walkthroughSpawn = getWalkthroughSpawnPosition();

  const initialWalkthroughPos = walkthroughSpawn.position;

  // Handle pointer lock change - initialize camera rotation on lock
  useEffect(() => {
    const handlePointerLockChange = () => {
      const canvas = document.querySelector('canvas');
      const isLocked = document.pointerLockElement === canvas;

      setViewerState(prev => ({ ...prev, isPointerLocked: isLocked }));

      if (isLocked && cameraRef.current) {
        // Initialize camera to face the entrance when pointer locks
        const euler = new THREE.Euler(0, walkthroughSpawn.yaw, 0, "YXZ");
        cameraRef.current.quaternion.setFromEuler(euler);
      } else {
        // Pointer unlocked
        if (viewerState.cameraMode === "walkthrough") {
          setViewerState(prev => ({ ...prev, cameraMode: "dollhouse" }));
        }
      }
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    return () => document.removeEventListener('pointerlockchange', handlePointerLockChange);
  }, [viewerState.cameraMode, walkthroughSpawn.yaw]);

  // Calculate dollhouse camera: elevated 45° isometric from road side
  const getDollhousePosition = useCallback((): [number, number, number] => {
    if (!box) return [0, 15, 10];

    // 2D→3D coordinate mapping: 2D X→3D X (East), 2D Y (North)→3D -Z (North=-Z)
    const centerX = (box.minX + box.maxX) / 2;
    const centerZ = -(box.minY + box.maxY) / 2;
    const plotWidth = box.maxX - box.minX;
    const plotHeight = box.maxY - box.minY;
    const plotDiagonal = Math.sqrt(plotWidth * plotWidth + plotHeight * plotHeight);

    // Distance: 1.5x plot diagonal for full framing
    const distance = plotDiagonal * 1.5;
    const height = distance * 0.7; // 45° elevation

    // Contract: North=-Z, South=+Z, East=+X, West=-X
    // Camera positioned on road side (outside plot), looking toward plot center
    let camX = centerX;
    let camZ = centerZ;

    if (facing === "south") {
      // Road at South (+Z), camera further South looking North
      camZ = centerZ + plotHeight / 2 + distance;
    } else if (facing === "north") {
      // Road at North (-Z), camera further North looking South
      camZ = centerZ - plotHeight / 2 - distance;
    } else if (facing === "west") {
      // Road at West (-X), camera further West looking East
      camX = centerX - plotWidth / 2 - distance;
    } else { // east
      // Road at East (+X), camera further East looking West
      camX = centerX + plotWidth / 2 + distance;
    }

    return [camX, height, camZ];
  }, [box, facing]);

  const dollhousePos = getDollhousePosition();

  return (
    <div className="relative h-full w-full bg-background">
      <Canvas
        camera={{
          position: viewerState.cameraMode === "walkthrough" ? initialWalkthroughPos : dollhousePos,
          fov: viewerState.cameraMode === "walkthrough" ? 75 : 50,
          near: 0.1,
          far: 300
        }}
        // Configure shadows with PCFShadowMap (PCFSoftShadowMap is deprecated in Three.js r168+)
        shadows={{
          type: THREE.PCFShadowMap,
        }}
        gl={{ preserveDrawingBuffer: true, antialias: true, alpha: true }}
        style={{ touchAction: "none" }}
      >
        <PerspectiveCamera
          ref={cameraRef}
          makeDefault
          position={viewerState.cameraMode === "walkthrough" ? initialWalkthroughPos : dollhousePos}
          fov={viewerState.cameraMode === "walkthrough" ? 75 : 50}
        />

        {/* Sky & fog */}
        <Environment
          preset="city"
          background={false}
        />
        <fog attach="fog" args={["#dce8f5", 50, 200]} />

        {/* Lighting */}
        <ambientLight intensity={0.8} color="#ffffff" />
        <hemisphereLight groundColor="#e8f0e0" intensity={0.6} />
        <directionalLight
          position={[15, 35, 15]}
          intensity={3.0}
          castShadow
          shadow-mapSize-width={4096}
          shadow-mapSize-height={4096}
          shadow-camera-near={0.5}
          shadow-camera-far={80}
          shadow-camera-left={-40}
          shadow-camera-right={40}
          shadow-camera-top={40}
          shadow-camera-bottom={-40}
          shadow-bias={-0.0005}
          shadow-normalBias={0.02}
        />

        {/* Ground plane */}
        <InfiniteGround plotBoundary={plot.boundary} />

        {/* Building & context */}
        <Building3D
          floors={floors}
          activeFloorId={activeFloorId}
          selectedRoomId={selectedRoomId}
          plot={plot}
          compliance={compliance}
          displayUnit={displayUnit}
          showAllFloors={viewerState.showAllFloors}
          activeFloorIndex={viewerState.activeFloorIndex}
          showSetbacks={viewerState.showSetbacks}
          showBuildableZone={viewerState.showBuildableZone}
          showRoomLabels={viewerState.showRoomLabels}
          facing={facing}
          cameraMode={viewerState.cameraMode}
          cameraDirectionRef={cameraDirectionRef}
        />

        {/* Contact shadows */}
        <ContactShadows opacity={0.25} scale={50} blur={4} far={50} position={[0, 0.08, 0]} />

        {/* Controls */}
        {viewerState.cameraMode === "dollhouse" && (
          <OrbitControls
            enablePan={true}
            enableZoom={true}
            enableRotate={true}
            minPolarAngle={0}
            maxPolarAngle={Math.PI / 2 - 0.01}
            minZoom={5}
            maxZoom={100}
            enableDamping={true}
            dampingFactor={0.05}
          />
        )}

        {viewerState.cameraMode === "walkthrough" && (
          <>
            <PointerLockControls
              ref={controlsRef}
              onUnlock={() => {
                if (viewerState.cameraMode === "walkthrough") {
                  setViewerState(prev => ({ ...prev, cameraMode: "dollhouse" }));
                }
              }}
            />
            <Crosshair visible={viewerState.isPointerLocked} />
            {/* First-person movement controls (game-like with useFrame) */}
            <FirstPersonControls
              cameraRef={cameraRef}
              enabled={viewerState.cameraMode === "walkthrough"}
              walkSpeed={WALK_SPEED}
              sprintSpeed={SPRINT_SPEED}
              onLocationChange={(loc) => setViewerState(prev => ({ ...prev, currentLocation: loc }))}
              onFacingChange={(face) => setViewerState(prev => ({ ...prev, currentFacing: face }))}
              activeFloorIndex={viewerState.activeFloorIndex}
              floors={floors}
              compliance={compliance}
              plot={plot}
              facing={facing}
              cameraDirectionRef={cameraDirectionRef}
            />
          </>
        )}
      </Canvas>

      {/* Top HUD */}
      <div className="absolute top-4 left-4 right-4 flex flex-col gap-2 items-start md:items-center pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-background/95 backdrop-blur-sm rounded-lg border border-border px-3 py-2 shadow-lg">
          <span className="text-sm font-medium text-foreground">3D View</span>
          <span className="px-2 py-0.5 text-xs bg-muted rounded text-muted-foreground">
            {activeFloor ? `${activeFloor.level === 0 ? "G" : `G+${activeFloor.level}`}` : "No floors"}
          </span>
          {totalFloors > 1 && (
            <div className="flex items-center gap-1 ml-2 border-l border-border pl-2">
              {floors.map((floor, index) => (
                <button
                  key={floor.id}
                  onClick={() => onFloorChange(index)}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                    index === viewerState.activeFloorIndex
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                  title={floor.level === 0 ? "Ground Floor" : `Floor ${floor.level}`}
                >
                  {floor.level === 0 ? "G" : floor.level.toString()}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-background/95 backdrop-blur-sm rounded-lg border border-border px-3 py-2 shadow-lg">
          <label className="flex items-center gap-1.5 text-sm text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={viewerState.showSetbacks}
              onChange={(e) => setViewerState((prev) => ({ ...prev, showSetbacks: e.target.checked }))}
              className="rounded border-border text-primary focus:ring-primary"
            />
            Setbacks
          </label>
          <label className="flex items-center gap-1.5 text-sm text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={viewerState.showBuildableZone}
              onChange={(e) => setViewerState((prev) => ({ ...prev, showBuildableZone: e.target.checked }))}
              className="rounded border-border text-primary focus:ring-primary"
            />
            Buildable Zone
          </label>
          <label className="flex items-center gap-1.5 text-sm text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={viewerState.showRoomLabels}
              onChange={(e) => setViewerState((prev) => ({ ...prev, showRoomLabels: e.target.checked }))}
              className="rounded border-border text-primary focus:ring-primary"
            />
            Room Labels
          </label>
          <label className="flex items-center gap-1.5 text-sm text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={viewerState.showAllFloors}
              onChange={(e) => setViewerState((prev) => ({ ...prev, showAllFloors: e.target.checked }))}
              className="rounded border-border text-primary focus:ring-primary"
            />
            All Floors
          </label>
        </div>
      </div>

      {/* Bottom info bar */}
      {activeFloor && (
        <div className="absolute bottom-4 left-4 right-4 flex justify-center md:justify-start pointer-events-none">
          <div className="pointer-events-auto bg-background/95 backdrop-blur-sm rounded-lg border border-border px-4 py-2 shadow-lg text-sm text-muted-foreground">
            Floor: <span className="text-foreground font-medium">{activeFloor.name}</span> |{" "}
            Rooms: <span className="text-foreground font-medium">{activeFloor.rooms.length}</span> |{" "}
            Openings: <span className="text-foreground font-medium">{activeFloor.openings.length}</span> |{" "}
            Height: <span className="text-foreground font-medium">{activeFloor.heightM}m</span>
          </div>
        </div>
      )}

      {/* Floating 3D Control Pill */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1 bg-background/95 backdrop-blur-sm rounded-full border border-border px-3 py-2 shadow-lg">
          {/* Camera Mode Toggle */}
          <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5" role="group" aria-label="Camera mode">
            <button
              type="button"
              onClick={() => setViewerState(prev => ({ ...prev, cameraMode: "dollhouse" }))}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                viewerState.cameraMode === "dollhouse"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Dollhouse Orbit"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" strokeWidth="1.5" />
                <path d="M12 2a10 10 0 0 1 10 10" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setViewerState(prev => ({ ...prev, cameraMode: "walkthrough" }))}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                viewerState.cameraMode === "walkthrough"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="First-Person Walkthrough"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="12" cy="7" r="4" strokeWidth="1.5" />
              </svg>
            </button>
          </div>

          <span className="mx-2 h-5 w-px bg-border" />

          {/* Floor Visibility Toggle */}
          <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5" role="group" aria-label="Floor visibility">
            <button
              type="button"
              onClick={() => setViewerState(prev => ({ ...prev, showAllFloors: true }))}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                viewerState.showAllFloors
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="All Floors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="3" y="3" width="7" height="7" rx="1" strokeWidth="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1" strokeWidth="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1" strokeWidth="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setViewerState(prev => ({ ...prev, showAllFloors: false }))}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                !viewerState.showAllFloors
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Active Floor Only"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="3" y="3" width="18" height="18" rx="2" strokeWidth="1.5" />
                <line x1="3" y1="12" x2="21" y2="12" strokeWidth="1.5" />
              </svg>
            </button>
          </div>

          <span className="mx-2 h-5 w-px bg-border" />

          {/* Setbacks Overlay Toggle */}
          <button
            type="button"
            onClick={() => setViewerState(prev => ({ ...prev, showSetbacks: !prev.showSetbacks }))}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              viewerState.showSetbacks
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
            title="Toggle Setbacks Overlay"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <rect x="3" y="3" width="18" height="18" rx="2" strokeWidth="1.5" stroke="currentColor" fill="rgba(239,68,68,0.15)" />
              <path d="M3 9h18M3 15h18M9 3v18M15 3v18" strokeWidth="1" stroke="rgba(239,68,68,0.5)" />
            </svg>
          </button>

          <span className="mx-2 h-5 w-px bg-border" />

          {/* Room Labels Toggle */}
          <button
            type="button"
            onClick={() => setViewerState(prev => ({ ...prev, showRoomLabels: !prev.showRoomLabels }))}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              viewerState.showRoomLabels
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
            title="Toggle Room Labels"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <rect x="3" y="7" width="18" height="10" rx="2" strokeWidth="1.5" />
              <path d="M7 7v10M17 7v10" strokeWidth="1.5" />
            </svg>
          </button>

          <span className="mx-2 h-5 w-px bg-border" />

          {/* Reset Camera */}
          <button
            type="button"
            onClick={() => {
              setViewerState(prev => ({ ...prev, cameraMode: "dollhouse" }));
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title="Reset Camera"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M3 3v5h5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {viewerState.cameraMode === "walkthrough" && (
            <span className="ml-2 px-2 py-1 text-xs text-emerald-600 bg-emerald-50 rounded">
              WASD/Arrows to move · Click to look · Shift to sprint · Esc to exit
            </span>
          )}
          {/* Walkthrough quick actions */}
          {viewerState.cameraMode === "walkthrough" && (
            <>
              <span className="mx-2 h-5 w-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  // Stand on Road - teleport to road spawn position
                  if (cameraRef.current) {
                    cameraRef.current.position.set(...walkthroughSpawn.position);
                    // Reset yaw/pitch to face the entrance
                    const euler = new THREE.Euler(0, walkthroughSpawn.yaw, 0, "YXZ");
                    cameraRef.current.quaternion.setFromEuler(euler);
                  }
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                title="Stand on Road (Teleport to entrance)"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <polyline points="9 22 9 12 15 12 15 22" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <span className="mx-2 h-5 w-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  setViewerState(prev => ({ ...prev, cameraMode: "dollhouse" }));
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                title="Reset to Dollhouse View"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M3 3v5h5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Walkthrough Location HUD - Bottom Left */}
      {viewerState.cameraMode === "walkthrough" && (
        <div className="absolute bottom-4 left-4 z-20 pointer-events-none">
          <div className="pointer-events-auto bg-background/95 backdrop-blur-sm rounded-lg border border-border px-4 py-3 shadow-lg min-w-[200px]">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1">
              <span className="px-2 py-0.5 bg-primary/10 text-primary rounded">LOCATION</span>
            </div>
            <div className="flex flex-col gap-1 text-sm">
              <div className="flex items-center gap-2">
                <span className="text-foreground font-medium">{viewerState.currentLocation}</span>
                {viewerState.currentLocation !== "On Road" && viewerState.currentLocation !== "Front Setback" && (
                  <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded text-xs">Inside</span>
                )}
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <span>Facing:</span>
                <span className="text-foreground font-mono font-medium">{viewerState.currentFacing}</span>
              </div>
              <div className="flex items-center gap-2 text-muted-foreground border-t border-border pt-1 mt-1">
                <span>Floor:</span>
                <span className="text-foreground font-medium">
                  {activeFloor ? (activeFloor.level === 0 ? "Ground" : `G+${activeFloor.level}`) : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}