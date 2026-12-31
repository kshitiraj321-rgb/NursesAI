/**
 * Nursing Drug Dosage Calculator — `dosage`
 * Formula: Volume to Administer (mL) = (Ordered Dose / Available Dose) × Available Volume (mL)
 * Rounding: 2 decimal places.
 * GOVERNANCE: Pure deterministic TypeScript. AI must NEVER compute this.
 */
import type { CalcResult } from "./types";

const MAX_VOLUME_ML = 10_000;

export function calcDrugDosage(
  orderedDose: number,
  availableDose: number,
  availableVolumeMl: number,
  doseUnit: string = "mg"
): CalcResult {
  if (!isFinite(orderedDose) || orderedDose <= 0) {
    return { ok: false, error: "Ordered dose must be greater than zero." };
  }
  if (!isFinite(availableDose) || availableDose <= 0) {
    return { ok: false, error: "Available dose must be greater than zero." };
  }
  if (!isFinite(availableVolumeMl) || availableVolumeMl <= 0 || availableVolumeMl > MAX_VOLUME_ML) {
    return {
      ok: false,
      error: `Available volume must be greater than zero and at most ${MAX_VOLUME_ML.toLocaleString()} mL.`,
    };
  }

  const safeUnit = doseUnit.trim() || "units";
  const raw = (orderedDose / availableDose) * availableVolumeMl;
  const value = Math.round(raw * 100) / 100;
  const formulaDisplay = `(${orderedDose} ${safeUnit} ÷ ${availableDose} ${safeUnit}) × ${availableVolumeMl} mL = ${value} mL`;

  let warning: string | undefined;
  if (orderedDose > availableDose * 5) {
    warning = "Notice: Ordered dose is more than 5× the single available unit strength. Independently double-check the order and units before administration.";
  }

  return { ok: true, value, unit: "mL", formulaDisplay, warning };
}
