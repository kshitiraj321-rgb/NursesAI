/**
 * Body Mass Index (BMI) Calculator — `bmi`
 * Formula: BMI = weight_kg / (height_m ^ 2)
 * Rounding: 1 decimal place.
 * GOVERNANCE: Pure deterministic TypeScript. AI must NEVER compute this.
 */
import type { CalcResult } from "./types";

const MIN_WEIGHT_KG = 1;
const MAX_WEIGHT_KG = 500;
const MIN_HEIGHT_CM = 30;
const MAX_HEIGHT_CM = 280;

export function calcBMI(weightKg: number, heightCm: number): CalcResult {
  if (!isFinite(weightKg) || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) {
    return {
      ok: false,
      error: `Weight must be between ${MIN_WEIGHT_KG} and ${MAX_WEIGHT_KG} kg.`,
    };
  }
  if (!isFinite(heightCm) || heightCm < MIN_HEIGHT_CM || heightCm > MAX_HEIGHT_CM) {
    return {
      ok: false,
      error: `Height must be between ${MIN_HEIGHT_CM} and ${MAX_HEIGHT_CM} cm.`,
    };
  }

  const heightM = heightCm / 100;
  const raw = weightKg / (heightM * heightM);
  const value = Math.round(raw * 10) / 10;
  const formulaDisplay = `${weightKg} kg ÷ (${heightM.toFixed(2)} m)² = ${value} kg/m²`;

  let warning: string | undefined;
  if (value < 18.5) {
    warning = "Reference notice: Adult BMI below 18.5 kg/m² is generally classified as underweight. Use age/population-specific charts where indicated.";
  } else if (value >= 30) {
    warning = "Reference notice: Adult BMI ≥ 30.0 kg/m² is generally classified as obese. Follow institutional assessment protocols.";
  } else if (value >= 25) {
    warning = "Reference notice: Adult BMI 25.0–29.9 kg/m² is generally classified as overweight (WHO standard; Asian-Indian cutoffs may differ).";
  } else if (value >= 23.0) {
    warning = "Reference notice: WHO classifies adult BMI 18.5–24.9 kg/m² as normal weight; under Asian-Indian cutoffs, 23.0–24.9 kg/m² is considered overweight. Use population-specific guidance where indicated.";
  }

  return { ok: true, value, unit: "kg/m²", formulaDisplay, warning };
}
