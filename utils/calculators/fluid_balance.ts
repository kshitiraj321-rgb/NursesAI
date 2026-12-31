/**
 * Fluid Balance Calculator — `fluid_balance`
 * Formula: Net Balance (mL) = Total Intake (mL) - Total Output (mL)
 * Rounding: nearest whole mL.
 * GOVERNANCE: Pure deterministic TypeScript. AI must NEVER compute this.
 */
import type { CalcResult } from "./types";

const MAX_DAILY_VOLUME_ML = 50_000;

export function calcFluidBalance(intakeMl: number, outputMl: number): CalcResult {
  if (!isFinite(intakeMl) || intakeMl < 0 || intakeMl > MAX_DAILY_VOLUME_ML) {
    return {
      ok: false,
      error: `Total intake must be between 0 and ${MAX_DAILY_VOLUME_ML.toLocaleString()} mL.`,
    };
  }
  if (!isFinite(outputMl) || outputMl < 0 || outputMl > MAX_DAILY_VOLUME_ML) {
    return {
      ok: false,
      error: `Total output must be between 0 and ${MAX_DAILY_VOLUME_ML.toLocaleString()} mL.`,
    };
  }

  const value = Math.round(intakeMl - outputMl);
  const sign = value > 0 ? "+" : "";
  const formulaDisplay = `${intakeMl} mL intake − ${outputMl} mL output = ${sign}${value} mL`;

  let warning: string | undefined;
  if (value > 1000) {
    warning = "Notice: Positive net balance exceeds +1,000 mL. Interpret alongside patient clinical status and institutional protocol.";
  } else if (value < -1000) {
    warning = "Notice: Negative net balance exceeds −1,000 mL. Interpret alongside patient clinical status and institutional protocol.";
  }

  return { ok: true, value, unit: "mL", formulaDisplay, warning };
}
