/**
 * West Bengal regulatory rule types (Phase 1).
 *
 * Rule tables for KMC, HMC, and the West Bengal Municipal (Building) Rules, 2007
 * will be JSON consumed by pure functions in this folder. These types describe
 * that data and the compliance result. They contain no numeric bylaws — those
 * belong in JSON schemas next to the engine, never in UI components.
 *
 * Every length is meters. Every area is square meters. FAR is a dimensionless
 * ratio (1.75). Ground coverage in a rule book is the published percentage.
 */

/** Municipal authorities covered in Phase 1. */
export const JURISDICTION_IDS = ["kmc", "hmc", "wb-municipal-2007"] as const;

export type JurisdictionId = (typeof JURISDICTION_IDS)[number];

/**
 * A sanctioning authority and the instrument its rule tables are drawn from.
 * `kmc` is the Kolkata Municipal Corporation, `hmc` is the Howrah Municipal
 * Corporation, and `wb-municipal-2007` is the West Bengal Municipal
 * (Building) Rules, 2007 for other municipalities.
 */
export interface Jurisdiction {
  id: JurisdictionId;
  name: string;
  /** Short citation, e.g. "Kolkata Municipal Corporation Building Rules". */
  instrument: string;
}

/**
 * Occupancy used to pick a rule row.
 * Aligned with the use groups municipal building rules schedule separately
 * (residential, educational, institutional, assembly, business, mercantile,
 * industrial, storage, hazardous). `mixed` is a plot that combines two or
 * more of those groups and must be resolved by the engine, not the UI.
 */
export const BUILDING_USE_GROUPS = [
  "residential",
  "commercial",
  "educational",
  "institutional",
  "assembly",
  "business",
  "mercantile",
  "industrial",
  "storage",
  "hazardous",
  "mixed",
] as const;

export type BuildingUseGroup = (typeof BUILDING_USE_GROUPS)[number];

/**
 * Optional band that decides whether a rule row applies.
 * Omit a field when the bylaw does not restrict that dimension.
 * Widths and heights are meters. Areas are square meters.
 */
export interface RuleApplicability {
  minPlotAreaSqM?: number;
  maxPlotAreaSqM?: number;
  minPlotWidthM?: number;
  maxPlotWidthM?: number;
  minAbuttingRoadWidthM?: number;
  maxAbuttingRoadWidthM?: number;
  minBuildingHeightM?: number;
  maxBuildingHeightM?: number;
}

/**
 * Minimum open space between a building face and the plot boundary.
 * One row is one band of plot size, road width, height, and use.
 */
export interface SetbackRule {
  id: string;
  jurisdictionId: JurisdictionId;
  useGroup: BuildingUseGroup;
  /** Minimum front (road-side) setback, meters. */
  frontM: number;
  /** Minimum rear setback, meters. */
  rearM: number;
  /** Minimum setback on each side, meters. */
  sideM: number;
  /**
   * When the bylaw requires a wider setback on one side only, that extra
   * minimum in meters. `sideM` remains the minimum for the other side.
   */
  sideOtherM?: number;
  appliesWhen?: RuleApplicability;
  notes?: string;
}

/**
 * Maximum floor area ratio, and the ground-coverage cap published with it.
 * FAR is total built floor area divided by plot area. Ground coverage is the
 * footprint divided by plot area. Both are ratios, not percentages.
 */
export interface FarRule {
  id: string;
  jurisdictionId: JurisdictionId;
  useGroup: BuildingUseGroup;
  /** Maximum FAR. Example: 2.5 allows floor area of 2.5 times the plot. */
  maxFar: number;
  /**
   * Maximum ground coverage as a fraction of plot area.
   * Example: 0.5 means the footprint may cover half the plot.
   * Absent when this row only limits FAR.
   */
  maxGroundCoverage?: number;
  appliesWhen?: RuleApplicability;
  notes?: string;
}

/** Outcome of one bylaw comparison. Limits use the same unit as `actual`. */
export type ComplianceCheckStatus = "pass" | "fail" | "incomplete";

export type ComplianceUnit = "m" | "sq_m" | "ratio";

export interface ComplianceCheck {
  /**
   * Stable code the UI can switch on.
   * Examples: `setback.front`, `setback.rear`, `setback.side`, `far`,
   * `ground_coverage`.
   */
  code: string;
  status: ComplianceCheckStatus;
  /** Human-readable explanation. The engine produces this; the UI only displays it. */
  message: string;
  /** Measured value in `unit`. Omitted when the input needed to measure it is missing. */
  actual?: number;
  /** Bylaw limit in `unit`. Omitted when no rule row matched. */
  limit?: number;
  unit?: ComplianceUnit;
  ruleId?: string;
}

/**
 * Use groups the Phase 1 rule books tabulate.
 * `commercial` covers business and mercantile. `mixed` is the mixed-use column.
 * Finer occupancies on {@link BuildingUseGroup} are mapped onto these four
 * before a book is queried.
 */
export const REGULATORY_USE_GROUPS = [
  "residential",
  "commercial",
  "industrial",
  "mixed",
] as const;

export type RegulatoryUseGroup = (typeof REGULATORY_USE_GROUPS)[number];

/** One use group, or several groups that share a row. */
export type UseGroupSelector = RegulatoryUseGroup | RegulatoryUseGroup[];

/**
 * A setback length from a rule table.
 * Fixed rows set `meters`. Rows written as a percentage of building height set
 * `pctOfHeight` (0.15 means 15 percent). `minM` and `maxM` encode
 * "whichever is more" and "whichever is less".
 */
export interface SetbackSpec {
  meters?: number;
  pctOfHeight?: number;
  minM?: number;
  maxM?: number;
}

/** Inclusive/exclusive interval. A null maximum means the band is open-ended. */
export interface RuleInterval {
  min: number;
  minExclusive?: boolean;
  max: number | null;
  maxExclusive?: boolean;
}

/** One ground-coverage row. Percent is the figure the bylaw publishes, not a ratio. */
export interface GroundCoverageBand {
  id: string;
  useGroup: UseGroupSelector;
  /** Plot area this row covers, in square meters. */
  plotArea: RuleInterval;
  maxGroundCoveragePct: number;
  /**
   * When set, coverage is `maxGroundCoveragePct` at the start of `plotArea`
   * and this value at the end, linearly. Used for the 200–500 sq m interpolation.
   */
  interpolateToPct?: number;
}

/** One FAR row. `maxFar` is the ratio (2.25), not a percent. Zero means not permissible. */
export interface FarBand {
  id: string;
  useGroup: UseGroupSelector;
  /** Abutting road width, in meters. */
  roadWidth: RuleInterval;
  /** Present when the row applies only to a plot-area band, such as an HMC small-plot relaxation. */
  plotArea?: RuleInterval;
  maxFar: number;
}

/** One open-space row. Height and, where the bylaw splits them, plot area. */
export interface SetbackBand {
  id: string;
  useGroup: UseGroupSelector;
  /** Building height, in meters, measured from plot datum to the highest floor top. */
  height: RuleInterval;
  plotArea?: RuleInterval;
  front: SetbackSpec;
  rear: SetbackSpec;
  side1: SetbackSpec;
  side2: SetbackSpec;
}

/**
 * Minimum room size kept for a later room-by-room check.
 * The plot evaluator does not apply these yet.
 */
export interface HabitableRoomMinimums {
  minAreaSqM: number;
  minWidthM: number;
  minHeightM: number;
  /** Other habitable rooms when the rules treat the first room separately. */
  furtherRoomMinAreaSqM?: number;
  furtherRoomMinWidthM?: number;
  kitchenMinAreaSqM?: number;
  kitchenMinWidthM?: number;
  kitchenMinHeightM?: number;
  kitchenDiningMinAreaSqM?: number;
  kitchenDiningMinWidthM?: number;
}

/** Tighter room minima for a plot-size band. First matching override wins. */
export interface HabitableRoomOverride extends HabitableRoomMinimums {
  useGroup: UseGroupSelector;
  plotArea: RuleInterval;
}

/** Warning copied onto the result when permissible FAR is zero. */
export interface AccessWarning {
  useGroup: UseGroupSelector;
  warning: string;
}

/**
 * One authority's lookup tables. Numeric bylaws live here, in JSON,
 * not in components and not as constants inside the evaluator.
 */
export interface RuleBook {
  id: JurisdictionId;
  name: string;
  instrument: string;
  /** Where the figures come from, including the amendment that changed them. */
  sourceNote: string;
  habitableRoom: HabitableRoomMinimums;
  habitableRoomOverrides?: HabitableRoomOverride[];
  /** Emitted when the matched FAR row is zero. */
  accessWarnings: AccessWarning[];
  groundCoverage: GroundCoverageBand[];
  far: FarBand[];
  setbacks: SetbackBand[];
}

/** Axis-aligned buildable rectangle, in meters, after open spaces are inset. */
export interface BuildableEnvelope {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Limits for a plot before any walls are drawn.
 * Lengths are meters. Areas are square meters. `maxFar` is a ratio.
 * `maxGroundCoveragePct` is the published percentage.
 */
export interface PlotComplianceEvaluation {
  setbacks: {
    front: number;
    rear: number;
    side1: number;
    side2: number;
  };
  maxGroundCoveragePct: number;
  maxGroundFootprintSqm: number;
  maxFar: number;
  maxBuiltUpAreaSqm: number;
  buildableEnvelope: BuildableEnvelope;
  warnings: string[];
}

/** Rolled-up result of evaluating every applicable Phase 1 check for one project. */
export interface ComplianceResult {
  jurisdictionId: JurisdictionId;
  useGroup: BuildingUseGroup;
  /**
   * `compliant` when every check passed.
   * `non_compliant` when any check failed.
   * `incomplete` when a required input or rule row is missing and nothing failed.
   */
  status: "compliant" | "non_compliant" | "incomplete";
  checks: ComplianceCheck[];
  /** ISO-8601 timestamp of the evaluation. */
  evaluatedAt: string;
}
