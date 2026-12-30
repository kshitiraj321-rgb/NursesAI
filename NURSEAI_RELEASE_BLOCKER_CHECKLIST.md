# NURSEAI — RELEASE BLOCKER CHECKLIST

**Project:** `E:\NursesAI` | **Date:** 2026-12-31

| # | Gate / Blocker | Scope | Status | Owner Action Required |
|---|---|---|---|---|
| 1 | RC APK `72643ec7-af8d-4c7a-89dd-6db81fd8b67a` finishes building | Internal Testing | **PENDING** | Wait for EAS completion (`npx eas build:view 72643ec7-...`) |
| 2 | Physical Android device QA checklist | Internal / Beta | **NOT VERIFIED** | Install APK on real Android device and execute `NURSEAI_ANDROID_DEVICE_TEST_REPORT.md` |
| 3 | Configure EAS `preview` env vars (`EXPO_PUBLIC_API_URL`) | Beta (AskAI live) | **BLOCKED** | Set backend URL via `eas env:create --environment preview` |
| 4 | Isolated staging Firebase Admin + Upstash Redis credentials | Staging / Beta | **BLOCKED** | Provision staging keys & run live `firestoreKnowledgeStore` smoke test |
| 5 | Live NCBI PubMed ingestion on staging host | RAG Activation | **BLOCKED** | Run `scripts/ingest-pubmed.ts` from host with HTTPS egress to `eutils.ncbi.nlm.nih.gov` |
| 6 | Qualified human clinical review (`0/64` topics, `0/128` concepts, `0/227` Qs) | Production | **BLOCKED** | Complete clinical sign-off before promoting any `REVIEW_REQUIRED` content |
| 7 | Production `firestore.rules` deployment & backend deploy | Production | **APPROVAL-GATED** | Explicit owner authorization required after staging smoke tests |
