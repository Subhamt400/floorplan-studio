/**
 * Local library of saved floor plans.
 * The drawing itself stays in meters. `plotSummary` is a display label only.
 */

import type { BuildingUseGroup, JurisdictionId } from "@/engine/rules/types";
import { convertLength } from "@/engine/geometry/units";
import { formatLength, measurePlot } from "@/components/wizard/draft";
import type { Floor, Plot, Unit } from "@/types/floorplan";

const LIBRARY_KEY = "wb-floorplan-studio.projects";
const OPEN_KEY = "wb-floorplan-studio.open-project";
const LEGACY_KEY = "wb-floorplan-studio.active-project";

const JURISDICTION_LABEL: Record<string, string> = {
  kmc: "KMC",
  hmc: "HMC",
  "wb-municipal-2007": "WB Municipality",
};

export type ProjectDisplayUnit = "ft" | "m" | "katha";

/** The editor document, without selection, tool, or derived compliance. */
export interface ProjectSnapshot {
  plot: Plot;
  buildingUse: BuildingUseGroup;
  floors: Floor[];
  activeFloorId: string;
  isProjectForSale: boolean;
  units: Unit[];
  displayUnit: ProjectDisplayUnit;
}

export interface SavedProject {
  id: string;
  name: string;
  /** ISO timestamp of the last save or rename. */
  updatedAt: string;
  /** Short jurisdiction label, such as KMC. */
  jurisdiction: string;
  /** Display line such as "30×40 ft · KMC". */
  plotSummary: string;
  snapshot: ProjectSnapshot;
}

export function listProjects(): SavedProject[] {
  return readLibrary().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

export function saveProject(project: SavedProject): void {
  const library = readLibrary().filter((item) => item.id !== project.id);
  library.push(project);
  writeLibrary(library);
  rememberOpenProject(project.id);
}

export function loadProject(id: string): SavedProject | null {
  return readLibrary().find((item) => item.id === id) ?? null;
}

export function deleteProject(id: string): void {
  writeLibrary(readLibrary().filter((item) => item.id !== id));
  if (readOpenProjectId() === id) rememberOpenProject(null);
}

export function readOpenProjectId(): string | null {
  if (typeof window === "undefined") return null;
  migrateLegacy();
  const id = window.localStorage.getItem(OPEN_KEY);
  return id && id.length > 0 ? id : null;
}

export function rememberOpenProject(id: string | null): void {
  if (typeof window === "undefined") return;
  if (!id) {
    window.localStorage.removeItem(OPEN_KEY);
    return;
  }
  window.localStorage.setItem(OPEN_KEY, id);
}

export function jurisdictionLabel(jurisdictionId: string): string {
  return JURISDICTION_LABEL[jurisdictionId] ?? jurisdictionId;
}

/** Feet label used in the library, independent of the editor's display unit. */
export function formatPlotSummary(plot: Plot): string {
  const jurisdiction = jurisdictionLabel(plot.jurisdictionId);
  const measured = measurePlot(plot);
  if (!measured) return `Plot size not set · ${jurisdiction}`;
  const width = formatLength(convertLength(measured.widthM, "m", "ft"));
  const depth = formatLength(convertLength(measured.depthM, "m", "ft"));
  return `${width}×${depth} ft · ${jurisdiction}`;
}

function readLibrary(): SavedProject[] {
  if (typeof window === "undefined") return [];
  migrateLegacy();
  try {
    const raw = window.localStorage.getItem(LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeProject).filter((item): item is SavedProject => item !== null);
  } catch {
    return [];
  }
}

function writeLibrary(projects: readonly SavedProject[]): void {
  window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(projects));
}

function migrateLegacy(): void {
  if (typeof window === "undefined") return;
  const raw = window.localStorage.getItem(LEGACY_KEY);
  if (!raw) return;
  window.localStorage.removeItem(LEGACY_KEY);
  try {
    const parsed = JSON.parse(raw) as Partial<ProjectSnapshot> & { projectId?: string; projectName?: string };
    const id = typeof parsed.projectId === "string" ? parsed.projectId : null;
    const plot = parsed.plot;
    if (!id || !plot || !Array.isArray(parsed.floors) || !Array.isArray(parsed.units)) return;
    const existing = window.localStorage.getItem(LIBRARY_KEY);
    const library = existing ? (JSON.parse(existing) as unknown[]) : [];
    const list = Array.isArray(library) ? library : [];
    const already = list.some((item) => item && typeof item === "object" && "id" in item && (item as { id: string }).id === id);
    if (!already) {
      const project = normalizeProject({
        id,
        name: parsed.projectName,
        updatedAt: new Date(0).toISOString(),
        snapshot: {
          plot,
          buildingUse: parsed.buildingUse,
          floors: parsed.floors,
          activeFloorId: parsed.activeFloorId,
          isProjectForSale: parsed.isProjectForSale,
          units: parsed.units,
          displayUnit: "m",
        },
      });
      if (project) {
        list.push(project);
        window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(list));
      }
    }
    if (!window.localStorage.getItem(OPEN_KEY)) window.localStorage.setItem(OPEN_KEY, id);
  } catch {
    // A broken legacy record is dropped. The library stays as it was.
  }
}

function normalizeProject(value: unknown): SavedProject | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<SavedProject>;
  const snapshot = record.snapshot;
  if (typeof record.id !== "string" || !snapshot || !snapshot.plot || !Array.isArray(snapshot.floors) || !Array.isArray(snapshot.units)) {
    return null;
  }
  const name = typeof record.name === "string" && record.name.trim() ? record.name.trim() : "Untitled";
  const jurisdictionId = snapshot.plot.jurisdictionId as JurisdictionId;
  return {
    id: record.id,
    name,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date(0).toISOString(),
    jurisdiction: typeof record.jurisdiction === "string" && record.jurisdiction ? record.jurisdiction : jurisdictionLabel(jurisdictionId),
    plotSummary: typeof record.plotSummary === "string" && record.plotSummary ? record.plotSummary : formatPlotSummary(snapshot.plot),
    snapshot: {
      plot: snapshot.plot,
      buildingUse: snapshot.buildingUse ?? "residential",
      floors: snapshot.floors,
      activeFloorId: typeof snapshot.activeFloorId === "string" ? snapshot.activeFloorId : (snapshot.floors[0]?.id ?? ""),
      isProjectForSale: snapshot.isProjectForSale === true,
      units: snapshot.units,
      displayUnit: snapshot.displayUnit === "ft" || snapshot.displayUnit === "katha" ? snapshot.displayUnit : "m",
    },
  };
}
