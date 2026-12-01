/**
 * Whether a project must register under the West Bengal RERA Rules, 2021,
 * and the registration fee those rules schedule from plot area and use.
 *
 * Areas are square meters. The fee is Indian rupees. This module does not
 * read the plan drawing; the caller passes the plot area, the unit count,
 * the use, and whether any unit is for sale.
 */

import type { BuildingUseGroup } from "@/engine/rules/types";

/** Plot area above this, in square meters, is one registration trigger. */
const AREA_TRIGGER_SQM = 500;

/** More units than this is the other registration trigger. */
const UNIT_TRIGGER = 8;

/** Plot area at or below this uses the lower fee rate. Above it, the higher rate. */
const FEE_BAND_SQM = 1000;

const RESIDENTIAL_RATE_INR = { small: 10, large: 20 } as const;
const OTHER_RATE_INR = { small: 50, large: 100 } as const;

export interface ReraApplicability {
  /** True only when the project is for sale and at least one trigger is met. */
  isApplicable: boolean;
  /** Thresholds that are met. Empty when the plot and the unit count are both within the exemption. */
  triggers: string[];
  /** Whole rupees. Rate × plot area, including projects that are not required to register. */
  estimatedFeeInr: number;
}

export function evaluateReraApplicability(
  plotAreaSqm: number,
  totalUnits: number,
  buildingUse: BuildingUseGroup,
  isForSale: boolean,
): ReraApplicability {
  const area = finiteNonNegative(plotAreaSqm);
  const units = finiteNonNegative(totalUnits);
  const triggers: string[] = [];
  if (area > AREA_TRIGGER_SQM) triggers.push("Plot area exceeds 500 sq. m.");
  if (units > UNIT_TRIGGER) triggers.push("Unit count exceeds 8 units.");
  const fee = quoteReraFee(area, buildingUse);

  return {
    isApplicable: isForSale === true && triggers.length > 0,
    triggers,
    estimatedFeeInr: fee.estimatedFeeInr,
  };
}

export interface ReraFeeQuote {
  rateInrPerSqm: number;
  /** Plot area the rate multiplies, in square meters. */
  chargeableAreaSqm: number;
  estimatedFeeInr: number;
  /** Which published row was used, including the rupee rate. */
  schedule: string;
}

/** Registration fee for a plot area and use. The UI prints `schedule` and the multiplication. */
export function quoteReraFee(plotAreaSqm: number, buildingUse: BuildingUseGroup): ReraFeeQuote {
  const area = finiteNonNegative(plotAreaSqm);
  const residential = buildingUse === "residential";
  const large = area > FEE_BAND_SQM;
  const rate = residential
    ? large
      ? RESIDENTIAL_RATE_INR.large
      : RESIDENTIAL_RATE_INR.small
    : large
      ? OTHER_RATE_INR.large
      : OTHER_RATE_INR.small;
  const useName = residential ? "Residential" : "Commercial, mixed, and industrial";
  const band = large ? "above 1,000 m²" : "1,000 m² or less";
  return {
    rateInrPerSqm: rate,
    chargeableAreaSqm: area,
    estimatedFeeInr: Math.round(area * rate),
    schedule: `${useName} plot ${band}: ₹${rate} per m².`,
  };
}

function finiteNonNegative(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value;
}
