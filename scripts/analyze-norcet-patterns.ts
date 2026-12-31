/**
 * Deterministic CLI runner for the NORCET Pattern Intelligence Engine.
 * Reads `data/practice/questions.json` strictly read-only and outputs
 * `NURSEAI_PATTERN_DATASET_PROFILE.json`.
 *
 * Usage:
 *   node --experimental-strip-types scripts/analyze-norcet-patterns.ts
 */
import * as fs from "fs";
import * as path from "path";
import { analyzeNorcetDataset, type SourceQuestionInput } from "../backend/norcet/patternEngine.ts";

const inputPath = path.resolve(process.argv[2] || "data/practice/questions.json");
const outputPath = path.resolve(process.argv[3] || "NURSEAI_PATTERN_DATASET_PROFILE.json");

const raw = JSON.parse(fs.readFileSync(inputPath, "utf8")) as SourceQuestionInput[];
const profile = analyzeNorcetDataset(raw);

fs.writeFileSync(outputPath, JSON.stringify(profile, null, 2) + "\n", "utf8");
console.log(
  JSON.stringify(
    {
      outputPath,
      schemaVersion: profile.schemaVersion,
      datasetHashSha256: profile.datasetHashSha256,
      totals: profile.totals,
      distributions: {
        byFormat: profile.distributions.byFormat,
        byCognitiveDemand: profile.distributions.byCognitiveDemand,
      },
    },
    null,
    2
  )
);
