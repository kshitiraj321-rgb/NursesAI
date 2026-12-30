# PYQ Safety Report

## Overview (Raw Report)
- **Total Records:** 299
- **Total Safe:** 249 (83.28%)
- **Total Quarantined:** 50 (16.72%)

## Reconciliation Notes

> [!NOTE]
> Raw chunk files are intentionally preserved; nothing has been deleted.

1. **Duplicate `Fundamentals` Entry:** Both `Fundamentals of Nursing` (`chunks/fundamentals-of-nursing.json`) and `Fundamentals` (`chunks/fundamentals.json`) represent the same **63** records (**54** safe, **9** quarantined). Only `Fundamentals of Nursing` is indexed in `data/pyq/manifest.json`.
2. **`Pharmacology` Excluded from Manifest:** `Pharmacology` (`chunks/pharmacology.json`) contains **9** records, with **0** safe and **9** quarantined (0.00% safe). Because it has 0 safe records, it is intentionally omitted from `data/pyq/manifest.json`.

### Reconciled Totals

| Scope | Total | Safe | Quarantined |
|---|---|---|---|
| Raw report sum (`safe-report.json`, includes duplicate) | 299 | 249 | 50 |
| Unique records across all subjects (deduplicating `Fundamentals`) | 236 | 195 | 41 |
| Indexed in `data/pyq/manifest.json` (7 chunks, excludes `Pharmacology`) | **227** | **195** | **32** |

## Breakdown by Subject

| Subject | Total | Safe | Quarantined | Safe % | In `manifest.json`? |
|---|---|---|---|---|---|
| Community Health Nursing | 3 | 3 | 0 | 100.00% | Yes |
| Fundamentals of Nursing | 63 | 54 | 9 | 85.71% | Yes |
| Fundamentals | 63 | 54 | 9 | 85.71% | No (duplicate of `Fundamentals of Nursing`) |
| General Aptitude | 3 | 2 | 1 | 66.67% | Yes |
| Medical-Surgical Nursing | 113 | 95 | 18 | 84.07% | Yes |
| Obstetrics & Gynaecology | 26 | 24 | 2 | 92.31% | Yes |
| Pediatric Nursing | 14 | 13 | 1 | 92.86% | Yes |
| Pharmacology | 9 | 0 | 9 | 0.00% | No (0 safe records; all quarantined) |
| Psychiatric Nursing | 5 | 4 | 1 | 80.00% | Yes |
