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
import { evaluatePlotCompliance } from "@/engine/rules/evaluator";
import type { BuildingUseGroup, PlotComplianceEvaluation } from "@/engine/rules/types";
import type { Floor, Plot } from "@/types/floorplan";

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
}

interface FloorplanState extends DocumentSnapshot {
  displayUnit: DisplayUnit;
  wizardCompleted: boolean;
  compliance: PlotComplianceEvaluation;
}

interface FloorplanActions {
  setPlotConfig: (config: PlotConfig) => void;
  setDisplayUnit: (unit: DisplayUnit) => void;
  completeWizard: () => void;
  resetWizard: () => void;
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

export const useFloorplanStore = create<FloorplanStore>()(
  temporal(
    (set, get) => ({
      ...initialDocument,
      displayUnit: "m",
      wizardCompleted: false,
      compliance: complianceFor(initialDocument),

      setPlotConfig: (config) => {
        const current = get();
        set({
          plot: config.plot,
          buildingUse: config.buildingUse,
          ...resolveFloors(config, current),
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
        set({
          ...document,
          wizardCompleted: false,
        });
        useFloorplanStore.temporal.getState().clear();
      },
    }),
    {
      partialize: (state): DocumentSnapshot => ({
        plot: state.plot,
        buildingUse: state.buildingUse,
        floors: state.floors,
        activeFloorId: state.activeFloorId,
      }),
      equality: (past, current) =>
        past.plot === current.plot &&
        past.buildingUse === current.buildingUse &&
        past.floors === current.floors &&
        past.activeFloorId === current.activeFloorId,
      limit: 100,
    },
  ),
);

useFloorplanStore.subscribe((state, previous) => {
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

export type FloorplanHistory = TemporalState<DocumentSnapshot>;
