# MIAA — SECURITY AUDIT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31

## Verified Security Controls
- **Auth & RBAC:** All `/review/*` and `/ask-v2` backend routes require verified Firebase ID tokens (`verifyToken`). Roles extracted exclusively from server-verified custom claims (`req.user`). Spoofed body/query roles are ignored.
- **Least privilege:** `STUDENT`, `REVIEWER`, and ordinary `ADMIN` cannot approve or publish clinical content.
- **Default-deny Firestore rules:** `firestore.rules:85-87` blocks all client reads/writes to server-only RAG and clinical review collections.
- **Prompt-injection isolation:** Retrieved RAG chunks wrapped in `<retrieved_evidence>` XML data boundaries (`documentPipeline.ts`).
- **Secrets hygiene:** `.env` files excluded from Git; staging probes printed key names only (`OPENAI_API_KEY`). No service account credentials committed.
- **Scoped idempotency:** Composite SHA-256 key (`uid:permission:itemId:key`) prevents cross-item/cross-actor collisions.
- **Deterministic safety calculations:** Zero AI involvement in nursing calculators (`iv_drip_rate`, `ml_per_hour`, `drops_per_min`, `temperature`, `weight`, `unit_conversion`, `bmi`, `fluid_balance`, `dosage`).

## Open Security / Infra Conditions
- Live Firestore security rules emulator run **BLOCKED** (Java runtime absent).
- Upstash distributed rate limiting falls back to in-memory mode locally until Redis credentials are configured.
- Production deployment & rule changes remain owner-approval gated.
