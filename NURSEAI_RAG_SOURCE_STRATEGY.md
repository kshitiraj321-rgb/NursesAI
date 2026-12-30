# NURSEAI — RAG SOURCE STRATEGY & APPROVED REGISTRY

**Project:** `E:\NursesAI` | **Date:** 2026-12-30 | **Implemented in:** `backend/rag/sourceRegistry.ts`

| Source ID | Organization | Region | Access Method | Legal Clearance | Automated Ingestion? |
|---|---|---|---|---|---|
| `SRC_NCBI_PUBMED` | National Library of Medicine (NIH) — PubMed | International | Official API (E-utilities) | `CLEARED` | **YES** (metadata/abstracts only; human clinical review required before `PUBLISHED`) |
| `SRC_WHO_PUBLIC` | World Health Organization (WHO) | International | Manual only | `PENDING` | NO (verify CC licence per publication) |
| `SRC_CDC_GUIDELINES` | CDC | International | Manual only | `PENDING` | NO (verify third-party exclusions) |
| `SRC_NICE_UK` | NICE (UK) | International | Manual only | `RESTRICTED` | NO |
| `SRC_INC_INDIA` | Indian Nursing Council (INC) | India | Manual only | `PENDING` | NO |
| `SRC_MOHFW_INDIA` | MoHFW, India | India | Manual only | `PENDING` | NO |
| `SRC_AIIMS_INDIA` | AIIMS New Delhi | India | Manual only | `RESTRICTED` | NO |

**Policy:** No uncontrolled generic scraping. Only HTTPS allowlisted hosts pass `backend/rag/urlSecurity.ts` (blocking HTTP, localhost, private RFC-1918, `169.254.169.254`, embedded credentials, disallowed MIME types, and payloads >5 MB).
