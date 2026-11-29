/**
 * West Bengal regulatory rule types (Phase 1).
 *
 * Rule tables for KMC, HMC, and the West Bengal Municipal (Building) Rules, 2007
 * will be JSON consumed by pure functions in this folder. These types describe
 * that data and the compliance result. They contain no numeric bylaws — those
 * belong in JSON schemas next to the engine, never in UI components.
 *
 * Every length is meters. Every area is square meters. FAR and coverage are
 * dimensionless ratios (0.5 means 50 percent).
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
