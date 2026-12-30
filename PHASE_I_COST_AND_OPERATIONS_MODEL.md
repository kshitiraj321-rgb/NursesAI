# NURSEAI — PHASE I: OPERATING COST & SCALABILITY MODEL

**Project:** `E:\NursesAI` | **Date:** 2026-12-30  
**Note:** Estimates below are planning assumptions — **NOT measured production bills**.

## Assumptions (Per Monthly Active User — MAU)
- Firestore: ~150 reads + ~60 writes/MAU/month (free tier covers small beta; Blaze pay-as-you-go thereafter)
- OpenAI `gpt-4.1-mini`: ~20 AskAI calls/MAU/month @ ~1,200 total tokens avg
- Backend hosting: Render single instance (~$7–$25/mo) → multi-instance + managed Redis (~$35–$100/mo at scale)

| Scale (MAU) | OpenAI Est. | Firestore Est. | Hosting / Redis Est. | Total Est. / Month |
|---|---|---|---|---|
| **100 users** | ~$1–$3 | $0 (free tier) | $0–$7 | **~$1–$10** |
| **1,000 users** | ~$10–$25 | ~$1–$5 | $7–$25 | **~$18–$55** |
| **10,000 users** | ~$100–$250 | ~$15–$50 | $50–$150 | **~$165–$450** |

## Measurable Risks Before Scaling
- Replace in-memory limiter with `createDistributedRateLimiter({ store: redisStore, failClosed: true })`.
- Add per-user daily AI quota & billing alerts before exceeding 1,000 MAU.
- Add Sentry/APM error monitoring and Firestore scheduled exports.
