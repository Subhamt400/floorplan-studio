"use client";

import { useMemo, useRef, useState, useEffect, useCallback } from "react";
import { Canvas } from "@react-three/fiber";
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
import type { Floor, Opening, OpeningEdge, Point, Room, Wall, WallKind } from "@/types/floorplan";
import { resolveWalls, wallBounds, thicknessFor } from "@/engine/geometry/walls";
import { edgeFrame, thicknessOnEdge } from "@/engine/geometry/openings";
import { boundingBox, type PlotSide } from "@/engine/geometry/polygon";
import { convertLength, type LengthUnit } from "@/engine/geometry/units";
import { formatLength } from "@/components/wizard/draft";

const FLOOR_HEIGHT = 3.0;
const SLAB_THICKNESS = 0.15;
const EYE_HEIGHT = 1.65;
const PLINTH_HEIGHT = 0.3;
const BOUNDARY_WALL_HEIGHT = 0.6;
const GATE_WIDTH = 3.5;

interface ViewerState {
  activeFloorIndex: number;
  showSetbacks: boolean;
  showBuildableZone: boolean;
  cameraMode: "dollhouse" | "walkthrough";
  walkSpeed: number;
  showAllFloors: boolean;
  showRoomLabels: boolean;
}

function formatDistance(meters: number, unit: DisplayUnit): string {
  const display: LengthUnit = unit === "ft" ? "ft" : "m";
  return `${formatLength(convertLength(meters, "m", display))} ${display}`;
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

  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = (box.minY + box.maxY) / 2;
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
  const plotHeight = box.maxY - box.minY;
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = (box.minY + box.maxY) / 2;
  const roadLength = Math.max(plotWidth, plotHeight) + 20; // Extend past plot
  const sidewalkWidth = 1.5;
  const curbHeight = 0.15;

  // Road extends along the facing direction
  const isNorthSouth = facing === "north" || facing === "south";
  const roadGeom = isNorthSouth
    ? { width: roadWidthM + sidewalkWidth * 2, length: roadLength }
    : { width: roadLength, length: roadWidthM + sidewalkWidth * 2 };

  // Position road at plot edge
  let roadOffset = 0;
  let roadRotation = 0;
  if (facing === "south") {
    roadOffset = -plotHeight / 2 - roadGeom.length / 2;
    roadRotation = 0;
  } else if (facing === "north") {
    roadOffset = plotHeight / 2 + roadGeom.length / 2;
    roadRotation = 0;
  } else if (facing === "west") {
    roadOffset = -plotWidth / 2 - roadGeom.length / 2;
    roadRotation = Math.PI / 2;
  } else { // east
    roadOffset = plotWidth / 2 + roadGeom.length / 2;
    roadRotation = Math.PI / 2;
  }

  return (
    <group position={[centerX, 0, centerZ]}>
      {/* Asphalt road surface */}
      <mesh receiveShadow rotation={[-Math.PI / 2, roadRotation, 0]} position={[0, 0.02, roadOffset]}>
        <planeGeometry args={[roadGeom.width, roadGeom.length]} />
        <meshStandardMaterial {...MATERIALS.asphalt} />
      </mesh>

      {/* Center dashed lane markings */}
      {Array.from({ length: Math.ceil(roadGeom.length / 3) }).map((_, i) => (
        <mesh key={`marking-${i}`} receiveShadow rotation={[-Math.PI / 2, roadRotation, 0]} position={[
          0,
          0.025,
          roadOffset + (i - Math.floor(roadGeom.length / 6)) * 3
        ]}>
          <planeGeometry args={[0.15, 2]} />
          <meshStandardMaterial {...MATERIALS.roadMarking} />
        </mesh>
      ))}

      {/* Sidewalks & curbs on both sides */}
      {[-1, 1].map((side) => {
        const sidewalkOffset = (roadWidthM / 2 + sidewalkWidth / 2) * side;
        const curbOffset = (roadWidthM / 2 + 0.05) * side;

        return (
          <group key={`sidewalk-${side}`}>
            {/* Curb */}
            <mesh receiveShadow castShadow rotation={[-Math.PI / 2, roadRotation, 0]} position={[
              curbOffset,
              curbHeight / 2 + 0.02,
              roadOffset
            ]}>
              <boxGeometry args={[0.1, curbHeight, roadGeom.length]} />
              <meshStandardMaterial {...MATERIALS.curb} />
            </mesh>

            {/* Sidewalk */}
            <mesh receiveShadow rotation={[-Math.PI / 2, roadRotation, 0]} position={[
              sidewalkOffset,
              curbHeight + 0.02,
              roadOffset
            ]}>
              <planeGeometry args={[sidewalkWidth, roadGeom.length]} />
              <meshStandardMaterial {...MATERIALS.sidewalk} />
            </mesh>
          </group>
        );
      })}

      {/* Bold road label */}
      <Html
        position={[
          Math.sin(roadRotation) * (roadWidthM / 2 + 2),
          0.5,
          roadOffset + Math.cos(roadRotation) * (roadWidthM / 2 + 2)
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

function PlotWithBoundary({ plot, facing, roadWidthM, setbacks, envelope }: {
  plot: { boundary: readonly Point[]; frontEdgeIndex: number; abuttingRoadWidthM: number };
  facing: PlotSide;
  roadWidthM: number;
  setbacks: { front: number; rear: number; side1: number; side2: number };
  envelope: { x: number; y: number; width: number; height: number };
}) {
  const box = useMemo(() => boundingBox(plot.boundary), [plot.boundary]);
  if (!box) return null;

  const plotWidth = box.maxX - box.minX;
  const plotHeight = box.maxY - box.minY;
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = (box.minY + box.maxY) / 2;
  const { front: frontInset, rear, side1, side2 } = setbacks;

  // Gate position on road-facing side
  const gateCenter = plotWidth / 2; // Center of plot width

  return (
    <group position={[centerX, 0, centerZ]}>
      {/* Plot ground pad - slightly raised */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <planeGeometry args={[plotWidth, plotHeight]} />
        <meshStandardMaterial {...MATERIALS.plotPad} />
      </mesh>

      {/* Boundary wall with gate opening */}
      <group position={[0, BOUNDARY_WALL_HEIGHT / 2, 0]}>
        {/* Front wall (road side) - with gate opening */}
        {facing === "south" && (
          <>
            {/* Left of gate */}
            <mesh castShadow receiveShadow position={[
              -(plotWidth - GATE_WIDTH) / 4,
              0,
              -(plotHeight / 2 - frontInset / 2)
            ]}>
              <boxGeometry args={[(plotWidth - GATE_WIDTH) / 2, BOUNDARY_WALL_HEIGHT, frontInset]} />
              <meshStandardMaterial {...MATERIALS.boundaryWall} />
            </mesh>
            {/* Right of gate */}
            <mesh castShadow receiveShadow position={[
              (plotWidth - GATE_WIDTH) / 4,
              0,
              -(plotHeight / 2 - frontInset / 2)
            ]}>
              <boxGeometry args={[(plotWidth - GATE_WIDTH) / 2, BOUNDARY_WALL_HEIGHT, frontInset]} />
              <meshStandardMaterial {...MATERIALS.boundaryWall} />
            </mesh>
            {/* Gate pillars */}
            {[-1, 1].map((side) => (
              <group key={`gate-pillar-${side}`} position={[
                side * GATE_WIDTH / 2,
                BOUNDARY_WALL_HEIGHT / 2 + 0.15,
                -(plotHeight / 2 - frontInset / 2)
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
            {/* ENTRANCE marker */}
            <Html
              position={[0, BOUNDARY_WALL_HEIGHT + 0.6, -(plotHeight / 2 - frontInset / 2) + 0.5]}
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#2d2d2d",
                whiteSpace: "nowrap",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                textShadow: "0 0 6px rgba(255,255,255,0.9)",
                transform: "translate(-50%, -50%)",
              }}
            >
              ENTRANCE
            </Html>
          </>
        )}

        {/* Rear wall */}
        {facing !== "south" && (
          <mesh castShadow receiveShadow position={[
            0,
            0,
            facing === "north" ? -(plotHeight / 2 - rear / 2) : plotHeight / 2 - rear / 2
          ]}>
            <boxGeometry args={[plotWidth, BOUNDARY_WALL_HEIGHT, rear]} />
            <meshStandardMaterial {...MATERIALS.boundaryWall} />
          </mesh>
        )}

        {/* Side walls */}
        <mesh castShadow receiveShadow position={[-(plotWidth / 2 - side1 / 2), 0, 0]}>
          <boxGeometry args={[side1, BOUNDARY_WALL_HEIGHT, plotHeight - frontInset - rear]} />
          <meshStandardMaterial {...MATERIALS.boundaryWall} />
        </mesh>
        <mesh castShadow receiveShadow position={[(plotWidth / 2 - side2 / 2), 0, 0]}>
          <boxGeometry args={[side2, BOUNDARY_WALL_HEIGHT, plotHeight - frontInset - rear]} />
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

  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = (box.minY + box.maxY) / 2;

  // Plinth covers the ground floor footprint + small margin
  const groundFloor = floors[0];
  const minX = Math.min(...groundFloor.rooms.map(r => r.x));
  const maxX = Math.max(...groundFloor.rooms.map(r => r.x + r.width));
  const minZ = Math.min(...groundFloor.rooms.map(r => r.y));
  const maxZ = Math.max(...groundFloor.rooms.map(r => r.y + r.height));

  const width = Math.max(envelope.width, maxX - minX + 1);
  const height = Math.max(envelope.height, maxZ - minZ + 1);

  return (
    <group position={[centerX, PLINTH_HEIGHT / 2, centerZ]}>
      <mesh castShadow receiveShadow position={[envelope.x - centerX + width / 2, 0, envelope.y - centerZ + height / 2]}>
        <boxGeometry args={[width, PLINTH_HEIGHT, height]} />
        <meshStandardMaterial {...MATERIALS.plinth} />
      </mesh>
      {/* Plinth top edge highlight */}
      <mesh castShadow receiveShadow position={[envelope.x - centerX + width / 2, PLINTH_HEIGHT / 2 + 0.01, envelope.y - centerZ + height / 2]}>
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
  const centerX = useMemo(() => (box.minX + box.maxX) / 2, [box.minX, box.maxX]);
  const centerZ = useMemo(() => (box.minY + box.maxY) / 2, [box.minY, box.maxY]);
  const plotWidth = useMemo(() => box.maxX - box.minX, [box.minX, box.maxX]);
  const plotHeight = useMemo(() => box.maxY - box.minY, [box.minY, box.maxY]);
  const frontInset = setbacks.front;
  const rear = setbacks.rear;
  const side1 = setbacks.side1;
  const side2 = setbacks.side2;

  if (!showSetbacks && !showBuildableZone) return null;

  return (
    <group position={[centerX, 0.07, centerZ]}>
      {showSetbacks && (
        <>
          <mesh>
            <planeGeometry args={[plotWidth, frontInset]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.1} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0, -(plotHeight - rear) / 2 - rear / 2]}>
            <planeGeometry args={[plotWidth, rear]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.1} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[-(plotWidth - side1) / 2 - side1 / 2, 0, 0]}>
            <planeGeometry args={[side1, plotHeight - frontInset - rear]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.08} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[(plotWidth - side2) / 2 + side2 / 2, 0, 0]}>
            <planeGeometry args={[side2, plotHeight - frontInset - rear]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.08} side={THREE.DoubleSide} />
          </mesh>
        </>
      )}

      {showBuildableZone && envelope.width > 0 && envelope.height > 0 && (
        <group position={[envelope.x - centerX, 0.01, envelope.y - centerZ]}>
          <mesh>
            <planeGeometry args={[envelope.width, envelope.height]} />
            <meshBasicMaterial color="#059669" transparent opacity={0.05} side={THREE.DoubleSide} />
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

function CardinalDirections({ box, facing }: { box: { minX: number; minY: number; maxX: number; maxY: number }; facing: PlotSide }) {
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = (box.minY + box.maxY) / 2;
  const plotWidth = box.maxX - box.minX;
  const plotHeight = box.maxY - box.minY;
  const radius = Math.max(plotWidth, plotHeight) / 2 + 5;

  const directions = [
    { label: "N", angle: -Math.PI / 2 },
    { label: "E", angle: 0 },
    { label: "S", angle: Math.PI / 2 },
    { label: "W", angle: Math.PI },
  ];

  return (
    <group position={[centerX, 0.3, centerZ]}>
      {directions.map((dir) => {
        const isNorth = dir.label === "N";
        const x = Math.cos(dir.angle) * radius;
        const z = Math.sin(dir.angle) * radius;
        return (
          <group key={dir.label} position={[x, 0, z]}>
            {isNorth && (
              <mesh>
                <coneGeometry args={[0.5, 1.5, 4]} />
                <meshStandardMaterial {...MATERIALS.northArrow} />
              </mesh>
            )}
            <Html
              position={[0, isNorth ? 1.8 : 0.5, 0]}
              style={{
                fontSize: isNorth ? "14px" : "11px",
                fontWeight: isNorth ? "700" : "500",
                color: isNorth ? "#c0392b" : "#4a4a4a",
                whiteSpace: "nowrap",
                textShadow: "0 0 4px rgba(255,255,255,0.8)",
                transform: "translate(-50%, -50%)",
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

function RoomLabels({ rooms, floorIndex, showLabels }: { rooms: Room[]; floorIndex: number; showLabels: boolean }) {
  if (!showLabels) return null;

  const y = floorIndex * FLOOR_HEIGHT + SLAB_THICKNESS + PLINTH_HEIGHT + 0.1;

  return (
    <group>
      {rooms.map((room) => (
        <Html
          key={room.id}
          position={[room.x + room.width / 2, y, room.y + room.height / 2]}
          style={{
            fontSize: "11px",
            fontWeight: 600,
            color: "#2d2d2d",
            whiteSpace: "nowrap",
            textAlign: "center",
            textShadow: "0 0 6px rgba(255,255,255,0.95)",
            pointerEvents: "none",
            transform: "translate(-50%, -50%)",
            maxWidth: `${room.width * 80}px`,
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {room.name}
        </Html>
      ))}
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

  return (
    <group position={[room.x + room.width / 2, y + SLAB_THICKNESS / 2, room.y + room.height / 2]}>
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
            bounds.x + bounds.width / 2,
            y + FLOOR_HEIGHT / 2 + SLAB_THICKNESS,
            bounds.y + bounds.height / 2,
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
              bounds.x + bounds.width / 2,
              y + FLOOR_HEIGHT + SLAB_THICKNESS,
              bounds.y + bounds.height / 2,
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
          position = [
            bounds.x + segmentCenter,
            y + FLOOR_HEIGHT / 2 + SLAB_THICKNESS,
            bounds.y + bounds.height / 2,
          ];
          rotation = [0, 0, 0];
          geometryArgs = [segmentLength, FLOOR_HEIGHT, thickness];
        } else {
          position = [
            bounds.x + bounds.width / 2,
            y + FLOOR_HEIGHT / 2 + SLAB_THICKNESS,
            bounds.y + segmentCenter,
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
              <mesh position={[0, 2.55, 0]} castShadow receiveShadow>
                <boxGeometry args={[segmentLength, 0.9, thickness + 0.04]} />
                <meshStandardMaterial {...MATERIALS.doorFrame} />
              </mesh>
              {/* Door leaf */}
              <mesh
                position={[0, 1.05, isExternal ? thickness / 2 + 0.02 : 0]}
                rotation={[0, opening.swingDirection?.includes("outward") ? Math.PI : 0, 0]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[segmentLength + 0.02, 2.1 + 0.02, 0.04]} />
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

function FloorGroup({ floor, floorIndex, selectedRoomId, showAllFloors, showRoomLabels }: {
  floor: Floor;
  floorIndex: number;
  selectedRoomId: string | null;
  showAllFloors: boolean;
  showRoomLabels: boolean;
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

      <RoomLabels rooms={floor.rooms} floorIndex={floorIndex} showLabels={showRoomLabels} />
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
  facing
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
            roadWidthM={plot.abuttingRoadWidthM}
            setbacks={compliance.setbacks}
            envelope={compliance.buildableEnvelope}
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
        <CardinalDirections box={box} facing={facing} />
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
// First-Person Controls (Polished)
// ─────────────────────────────────────────────────────────────────────────────

function FirstPersonControls({ cameraRef, enabled, walkSpeed = 2.5 }: {
  cameraRef: React.RefObject<THREE.PerspectiveCamera | null>;
  enabled: boolean;
  walkSpeed: number;
}) {
  const keysRef = useRef<Record<string, boolean>>({});
  const prevTimeRef = useRef(performance.now());
  const velocityRef = useRef(new THREE.Vector3());
  const collisionObjectsRef = useRef<THREE.Mesh[]>([]);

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

    const animate = () => {
      if (!enabled || !cameraRef.current) return;

      const now = performance.now();
      const delta = Math.min((now - prevTimeRef.current) / 1000, 0.1); // Cap delta
      prevTimeRef.current = now;

      const camera = cameraRef.current;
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

      // Smooth acceleration/deceleration
      const targetSpeed = input.length() > 0 ? walkSpeed : 0;
      const acceleration = input.length() > 0 ? 20 : 15;

      velocityRef.current.lerp(input.normalize().multiplyScalar(targetSpeed), acceleration * delta);

      if (velocityRef.current.length() > 0.01) {
        const move = velocityRef.current.clone().multiplyScalar(delta);

        // Simple collision check - raycast forward
        const raycaster = new THREE.Raycaster(
          camera.position.clone(),
          move.clone().normalize(),
          0,
          move.length() + 0.3
        );

        // Only check against external walls for collision
        const intersects = raycaster.intersectObjects(collisionObjectsRef.current, false);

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

        // Maintain eye height
        const floorHeight = Math.floor((camera.position.y - PLINTH_HEIGHT) / FLOOR_HEIGHT) * FLOOR_HEIGHT + PLINTH_HEIGHT;
        camera.position.y = floorHeight + EYE_HEIGHT;
      }

      requestAnimationFrame(animate);
    };

    requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [enabled, walkSpeed, cameraRef]);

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
  });

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<any>(null);

  const activeFloorIndex = floors.findIndex((f) => f.id === activeFloorId);

  useEffect(() => {
    if (activeFloorIndex >= 0) {
      setViewerState((prev) => ({ ...prev, activeFloorIndex }));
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

  // Handle pointer lock change
  useEffect(() => {
    const handlePointerLockChange = () => {
      if (document.pointerLockElement === document.querySelector('canvas')) {
        // Pointer locked - in walkthrough mode
      } else {
        // Pointer unlocked
        if (viewerState.cameraMode === "walkthrough") {
          setViewerState(prev => ({ ...prev, cameraMode: "dollhouse" }));
        }
      }
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    return () => document.removeEventListener('pointerlockchange', handlePointerLockChange);
  }, [viewerState.cameraMode]);

  const activeFloor = floors[viewerState.activeFloorIndex];
  const totalFloors = floors.length;

  const box = useMemo(() => boundingBox(plot.boundary), [plot.boundary]);
  const facing = useMemo(() => {
    if (!box) return "south";
    const normals: { x: number; y: number }[] = [];
    const { boundary } = plot;
    for (let i = 0; i < boundary.length; i++) {
      const a = boundary[i];
      const b = boundary[(i + 1) % boundary.length];
      normals.push({ x: -(b.y - a.y), y: b.x - a.x });
    }
    const frontNormal = normals[plot.frontEdgeIndex];
    if (!frontNormal) return "south";
    if (Math.abs(frontNormal.x) > Math.abs(frontNormal.y)) {
      return frontNormal.x > 0 ? "east" : "west";
    }
    return frontNormal.y > 0 ? "north" : "south";
  }, [plot.boundary, plot.frontEdgeIndex]);

  // Calculate initial camera position for walkthrough
  const getInitialWalkthroughPosition = useCallback((): [number, number, number] => {
    if (!activeFloor || activeFloor.rooms.length === 0) {
      const envelope = compliance.buildableEnvelope;
      return [
        envelope.x + envelope.width / 2,
        viewerState.activeFloorIndex * FLOOR_HEIGHT + PLINTH_HEIGHT + EYE_HEIGHT,
        envelope.y + envelope.height / 2
      ];
    }
    const room = activeFloor.rooms[0];
    return [
      room.x + room.width / 2,
      viewerState.activeFloorIndex * FLOOR_HEIGHT + PLINTH_HEIGHT + EYE_HEIGHT,
      room.y + room.height / 2
    ];
  }, [activeFloor, compliance.buildableEnvelope, viewerState.activeFloorIndex]);

  const initialWalkthroughPos = getInitialWalkthroughPosition();
  const dollhousePos: [number, number, number] = box ? [
    (box.minX + box.maxX) / 2,
    15,
    (box.minY + box.maxY) / 2 + 10
  ] : [0, 15, 10];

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
          <PointerLockControls
            ref={controlsRef}
            camera={cameraRef.current!}
            onUnlock={() => {
              if (viewerState.cameraMode === "walkthrough") {
                setViewerState(prev => ({ ...prev, cameraMode: "dollhouse" }));
              }
            }}
          />
        )}
        {/* First-person movement controls */}
        <FirstPersonControls
          cameraRef={cameraRef}
          enabled={viewerState.cameraMode === "walkthrough"}
          walkSpeed={viewerState.walkSpeed}
        />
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
              WASD/Arrows to move · Click to look · Esc to exit
            </span>
          )}
        </div>
      </div>
    </div>
  );
}