/**
 * Display-unit conversions for WB FloorPlan Studio.
 *
 * The engine stores every length in meters and every area in square meters.
 * Call these helpers only at the UI boundary (input parsing and labels).
 * Do not convert inside geometry math or regulatory checks.
 *
 * Declared constants, each used exactly and never rewritten via another unit:
 * - 1 foot = 0.3048 meters (international foot).
 * - 1 square foot = 0.09290304 square meters (0.3048 squared).
 * - 1 Katha = 720 square feet (West Bengal / Kolkata standard).
 * - 1 Katha = 66.8902 square meters (project constant from the architecture rules).
 * - 1 Katha = 16 Chhatak, so 1 Chhatak = 45 square feet = 66.8902 / 16 square meters.
 *
 * 720 square feet times 0.09290304 is 66.8901888 square meters. The published
 * Katha constant is 66.8902. Katha and Chhatak therefore convert to square
 * meters with 66.8902, and to square feet with 720. Those two paths are not
 * chained through each other.
 */

/** International foot, in meters. */
export const METERS_PER_FOOT = 0.3048;

/** 0.3048 squared. Exact terminating decimal. */
export const SQ_M_PER_SQ_FT = 0.09290304;

/** West Bengal Katha, in square feet. */
export const SQ_FT_PER_KATHA = 720;

/** West Bengal Katha, in square meters. Architecture-rule constant. */
export const SQ_M_PER_KATHA = 66.8902;

/** Chhatak subdivisions in one Katha. */
export const CHHATAK_PER_KATHA = 16;

/** 1 Chhatak = 45 square feet. */
export const SQ_FT_PER_CHHATAK = SQ_FT_PER_KATHA / CHHATAK_PER_KATHA;

/** 1 Chhatak = 66.8902 / 16 square meters. */
export const SQ_M_PER_CHHATAK = SQ_M_PER_KATHA / CHHATAK_PER_KATHA;

export type LengthUnit = "m" | "ft";

export type AreaUnit = "sq_m" | "sq_ft" | "katha" | "chhatak";

export function feetToMeters(feet: number): number {
  return feet * METERS_PER_FOOT;
}

export function metersToFeet(meters: number): number {
  return meters / METERS_PER_FOOT;
}

export function sqFtToSqM(sqFt: number): number {
  return sqFt * SQ_M_PER_SQ_FT;
}

export function sqMToSqFt(sqM: number): number {
  return sqM / SQ_M_PER_SQ_FT;
}

export function kathaToSqM(katha: number): number {
  return katha * SQ_M_PER_KATHA;
}

export function sqMToKatha(sqM: number): number {
  return sqM / SQ_M_PER_KATHA;
}

export function kathaToSqFt(katha: number): number {
  return katha * SQ_FT_PER_KATHA;
}

export function sqFtToKatha(sqFt: number): number {
  return sqFt / SQ_FT_PER_KATHA;
}

export function chhatakToKatha(chhatak: number): number {
  return chhatak / CHHATAK_PER_KATHA;
}

export function kathaToChhatak(katha: number): number {
  return katha * CHHATAK_PER_KATHA;
}

export function chhatakToSqM(chhatak: number): number {
  return chhatak * SQ_M_PER_CHHATAK;
}

export function sqMToChhatak(sqM: number): number {
  return sqM / SQ_M_PER_CHHATAK;
}

export function chhatakToSqFt(chhatak: number): number {
  return chhatak * SQ_FT_PER_CHHATAK;
}

export function sqFtToChhatak(sqFt: number): number {
  return sqFt / SQ_FT_PER_CHHATAK;
}

/** Convert a length. Identity when `from` and `to` match. */
export function convertLength(value: number, from: LengthUnit, to: LengthUnit): number {
  if (from === to) {
    return value;
  }
  const meters = from === "m" ? value : feetToMeters(value);
  return to === "m" ? meters : metersToFeet(meters);
}

/**
 * Convert an area into square meters, the internal unit.
 * Katha and Chhatak use {@link SQ_M_PER_KATHA}, not the square-foot factor.
 */
export function areaToSqM(value: number, unit: AreaUnit): number {
  switch (unit) {
    case "sq_m":
      return value;
    case "sq_ft":
      return sqFtToSqM(value);
    case "katha":
      return kathaToSqM(value);
    case "chhatak":
      return chhatakToSqM(value);
  }
}

/**
 * Convert square meters into a display unit.
 * Katha and Chhatak use {@link SQ_M_PER_KATHA}, not the square-foot factor.
 */
export function sqMToArea(sqM: number, unit: AreaUnit): number {
  switch (unit) {
    case "sq_m":
      return sqM;
    case "sq_ft":
      return sqMToSqFt(sqM);
    case "katha":
      return sqMToKatha(sqM);
    case "chhatak":
      return sqMToChhatak(sqM);
  }
}

/**
 * Convert between two area units.
 *
 * Katha ↔ square feet and Chhatak ↔ square feet use 720 square feet per Katha
 * exactly. Every other pair passes through square meters so the engine constant
 * 66.8902 stays the source of truth for land area.
 */
export function convertArea(value: number, from: AreaUnit, to: AreaUnit): number {
  if (from === to) {
    return value;
  }

  if (from === "katha" && to === "sq_ft") {
    return kathaToSqFt(value);
  }
  if (from === "sq_ft" && to === "katha") {
    return sqFtToKatha(value);
  }
  if (from === "chhatak" && to === "sq_ft") {
    return chhatakToSqFt(value);
  }
  if (from === "sq_ft" && to === "chhatak") {
    return sqFtToChhatak(value);
  }
  if (from === "katha" && to === "chhatak") {
    return kathaToChhatak(value);
  }
  if (from === "chhatak" && to === "katha") {
    return chhatakToKatha(value);
  }

  return sqMToArea(areaToSqM(value, from), to);
}
