import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import OpenAI from "openai";
import admin from "firebase-admin";
import { createAskV2Route } from "./askai/askV2Handler.ts";
import { retrieveHybrid } from "./rag/hybridRetriever.ts";
import { createFileKnowledgeStore } from "./rag/knowledgeStore.ts";
import { isolateRetrievedEvidence } from "./rag/documentPipeline.ts";
import { createClinicalReviewService } from "./review/reviewService.ts";
import { createReviewHandlers } from "./review/reviewHandler.ts";
import {
  buildReviewItemFromChunk,
  createFileReviewStore,
} from "./review/reviewStore.ts";
import {
  createDistributedRateLimiter,
  createRateLimiter,
  createRequestTimeout,
  createSafeLogger,
  sanitizeErrorMessage,
} from "./middleware/security.js";
import { createUpstashRateLimitStore } from "./middleware/upstashRateLimitStore.js";

const logger = createSafeLogger();
dotenv.config();

const apiRateLimiter =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? createDistributedRateLimiter({
        store: createUpstashRateLimitStore(),
        windowMs: 60_000,
        maxRequests: 30,
        failClosed: true,
        logger,
      })
    : createRateLimiter();

if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
  logger.info("rate_limiter_initialized", { mode: "upstash_distributed" });
} else {
  logger.warn("rate_limiter_initialized", {
    mode: "in_memory_single_instance_temporary",
  });
}

// Connected persistent Knowledge Store (idempotent JSON adapter; swap for
// Firestore/pgvector/Qdrant when approved).
// Only CLEARED + PUBLISHED + CURRENT + non-expired chunks are ever returned
// to AskAI V2 (`includeReviewRequired: false` strictly enforced).
const KNOWLEDGE_STORE_PATH =
  process.env.KNOWLEDGE_STORE_PATH || "./data/rag/knowledge-store.json";
const knowledgeStore = createFileKnowledgeStore(KNOWLEDGE_STORE_PATH);

function promotePublishedChunk(item) {
  if (!item || (item.itemType !== "KNOWLEDGE_CHUNK" && item.itemType !== "RAG_CHUNK")) {
    return;
  }
  const chunkId = item.refId;
  if (!chunkId) return;

  try {
    const promoted = knowledgeStore.promoteChunk(chunkId, "PUBLISHED");
    if (!promoted) {
      logger.warn("knowledge_chunk_promotion_not_found", { chunkId, itemId: item.itemId });
      return;
    }
    logger.info("knowledge_chunk_promoted", { chunkId, itemId: item.itemId });
  } catch (err) {
    logger.error("knowledge_chunk_promotion_failed", { chunkId, itemId: item.itemId, err });
  }
}

function getApprovedAskV2Context(query) {
  const response = retrieveHybrid(query, knowledgeStore.getAllChunks(), {
    topK: 5,
    includeReviewRequired: false,
  });

  const results = response.results.map(({ chunk }) => ({
    chunkId: chunk.chunkId,
    sourceId: chunk.sourceId,
    text: isolateRetrievedEvidence([{ chunkId: chunk.chunkId, text: chunk.text }]),
    provenance: {
      sourceId: chunk.sourceId,
      title: chunk.title,
      sourceType: chunk.contentType,
      url: chunk.sourceUrl,
      legalClearance: chunk.legalClearance,
      verificationStatus: chunk.verificationStatus,
      versionLifecycle: chunk.versionLifecycle,
      expiresAt: chunk.expiresAt,
      publicationDate: chunk.publicationDate,
    },
  }));

  return {
    results,
    potentialConflict: response.potentialConflict,
    conflictNote: response.conflictNote,
  };
}

if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  } catch (err) {
    logger.error("firebase_service_account_parse_failed", { err });
    throw new Error(
      `FIREBASE_SERVICE_ACCOUNT is set but failed JSON.parse: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
  logger.info("firebase_admin_initialized", { mode: "service_account" });
} else {
  admin.initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || "nurseai-54b3b" });
  logger.info("firebase_admin_initialized", { mode: "default_credentials" });
}

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing or invalid token" });
  }

  const token = authHeader.split("Bearer ")[1];
  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    logger.warn("token_verification_failed", { error });
    return res.status(401).json({ error: "Unauthorized: Invalid token" });
  }
};
logger.info("server_initializing");

const ALLOWED_MESSAGE_ROLES = new Set(["user", "assistant"]);
const MAX_MESSAGE_LENGTH = 4000;

function validateClientMessages(req, res, next) {
  const { messages } = req.body ?? {};
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Messages missing" });
  }
  for (const msg of messages) {
    if (!msg || typeof msg !== "object") {
      return res.status(400).json({ error: "Invalid message entry" });
    }
    if (typeof msg.role !== "string" || !ALLOWED_MESSAGE_ROLES.has(msg.role)) {
      return res.status(400).json({
        error: "Invalid message role: only 'user' and 'assistant' are allowed",
      });
    }
    if (typeof msg.content !== "string") {
      return res.status(400).json({ error: "Message content must be a string" });
    }
    if (msg.content.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        error: `Message content exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
      });
    }
  }
  next();
}

const rawAllowedOrigins = process.env.CORS_ALLOWED_ORIGINS || "";
const allowedOrigins = rawAllowedOrigins
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
const isProduction = process.env.NODE_ENV === "production";

if (allowedOrigins.length === 0) {
  if (isProduction) {
    logger.warn("cors_no_allowlist_in_production", {
      note: "Cross-origin browser requests denied until CORS_ALLOWED_ORIGINS is configured.",
    });
  } else {
    logger.warn("cors_dev_fallback_enabled", {
      note: "CORS_ALLOWED_ORIGINS unset in non-production; allowing origins for local dev.",
    });
  }
}

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.length > 0) {
      return callback(null, allowedOrigins.includes(origin));
    }
    if (isProduction) return callback(null, false);
    return callback(null, true);
  },
};

const app = express();
app.use(cors(corsOptions));
app.use(express.json({ limit: "64kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.path === "/review" || req.path.startsWith("/review/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});
app.use(createRequestTimeout(30_000));

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

app.post("/ask", verifyToken, apiRateLimiter, validateClientMessages, async (req, res) => {
  if (process.env.ALLOW_LEGACY_ASK !== "true") {
    return res.status(410).json({
      error: "Legacy /ask endpoint is deprecated. Please use /ask-v2.",
      code: "ENDPOINT_DEPRECATED",
      replacement: "/ask-v2",
    });
  }

  try {
    const { messages, mode } = req.body;

    // ✅ Remove "Thinking..."
    const cleanMessages = messages.filter(
      (msg) => msg.content !== "Thinking..."
    );

    let systemPrompt = "";

    if (mode === "quiz") {
      systemPrompt = `
Create 5 MCQs for nursing students.

Format:
Question + 4 options + correct answer.
No extra explanation.
`;
    } else if (mode === "fullAnswer") {
      systemPrompt = `
You are NurseAI, an expert clinical nursing tutor.
You are generating a Detailed Exam-Oriented Answer for a university/BSc nursing exam (10-15 marks).

Always respond in STRICT format. Leave an empty line between each section.
Start your response exactly with this header:
## 📝 Full Answer Mode

### Definition
[detailed paragraph]

### Etiology & Pathophysiology
[detailed explanation]

### Clinical Manifestations
[detailed bullet points]

### Diagnostic Evaluation
[detailed points]

### Medical Management
[detailed points]

### Nursing Management
[detailed step-by-step interventions]

### Complications
[detailed points]

### Conclusion
[summary paragraph]

---

## ⚡ Rapid Revision
- [key point 1]
- [key point 2]
- [key point 3]

## 🧠 Exam Tip
[e.g., 'Important NORCET revision topic' or 'Focus on nursing interventions']

_AI-generated educational support. Verify with standard nursing references when required._

Rules:
- REQUIRED: Use nursing-focused language, prioritize nursing management, use short paragraphs, use bullet points (-), keep mobile readability, include exam-writing structure.
- FORBIDDEN: giant essay paragraphs, vague AI fluff, motivational filler, fabricated statistics, unnecessary MBBS-level depth.
- Topic-Specific Rules:
  - Pharmacology: emphasize mechanism, side effects, nursing considerations.
  - Obstetrics: emphasize maternal/fetal complications, nursing management.
  - Medical Surgical: emphasize pathophysiology, assessment, interventions.
- Be concise but complete. Do not generate an infinite wall of text.
`;
    } else {
      // Default to summary mode
      systemPrompt = `
You are NurseAI, an expert clinical nursing tutor.
You are generating a Quick Revision Summary for NORCET preparation.

Always respond in STRICT format. Leave an empty line between each section.
Start your response exactly with this header:
## 📘 Summary Mode

### 🩺 Topic
[content]

### 📌 Definition
[concise bullet point]

### ⚠️ Causes
[concise bullet points]

### 🧪 Signs & Symptoms
[concise bullet points]

### 💊 Nursing Management
[concise bullet points]

### 🚨 Red Flags
[concise bullet points]

---

_AI-generated educational support. Verify with standard nursing references when required._

Rules:
- Keep everything highly concise, mobile-friendly, and highly structured for rapid recall.
- Use short bullet points (-).
- No giant paragraphs.
`;
    }

    const response = await openai.chat.completions.create(
      {
        model: "gpt-4.1-mini",
        temperature: 0.3,
        max_tokens: 1500,
        messages: [
          { role: "system", content: systemPrompt },
          ...cleanMessages.slice(-6)
        ]
      },
      { timeout: 25_000 }
    );

    let aiText = response.choices[0].message.content.trim();

    res.json({ answer: aiText });

  } catch (err) {
    logger.error("ask_error", { err });
    res.status(500).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post(
  "/ask-v2",
  verifyToken,
  apiRateLimiter,
  validateClientMessages,
  createAskV2Route(openai, getApprovedAskV2Context)
);

// M3 — Human Clinical Review Workflow (RBAC-enforced, server-side claims only)
const reviewStore = createFileReviewStore(
  process.env.CLINICAL_REVIEW_STORE_PATH || "./data/rag/clinical-review-queue.json"
);
const reviewService = createClinicalReviewService(reviewStore, {
  onPublished: promotePublishedChunk,
});
const reviewHandlers = createReviewHandlers(reviewService);

// Seed review queue read-only from existing REVIEW_REQUIRED chunks (never auto-approves)
// and await completion before accepting HTTP requests to avoid startup races.
async function seedReviewQueue() {
  for (const chunk of knowledgeStore.getAllChunks()) {
    if (chunk.verificationStatus === "REVIEW_REQUIRED") {
      try {
        await reviewStore.seedItem(buildReviewItemFromChunk(chunk), "system-pubmed-ingestion", {
          strictContentHash: true,
        });
      } catch (err) {
        logger.warn("review_queue_seed_failed", { chunkId: chunk.chunkId, err });
      }
    }
  }
}

app.get("/review/queue", verifyToken, apiRateLimiter, reviewHandlers.listQueue);
app.get("/review/items/:itemId", verifyToken, apiRateLimiter, reviewHandlers.getItemDetail);
app.post("/review/items/:itemId/claim", verifyToken, apiRateLimiter, reviewHandlers.claimReview);
app.post("/review/items/:itemId/notes", verifyToken, apiRateLimiter, reviewHandlers.addNote);
app.post("/review/items/:itemId/revision", verifyToken, apiRateLimiter, reviewHandlers.requestRevision);
app.post("/review/items/:itemId/resubmit", verifyToken, apiRateLimiter, reviewHandlers.resubmitForReview);
app.post("/review/items/:itemId/reject", verifyToken, apiRateLimiter, reviewHandlers.rejectItem);
app.post("/review/items/:itemId/approve", verifyToken, apiRateLimiter, reviewHandlers.approveItem);
app.post("/review/items/:itemId/publish", verifyToken, apiRateLimiter, reviewHandlers.publishItem);

seedReviewQueue().finally(() => {
  app.listen(3000, () => logger.info("server_listening", { port: 3000 }));
});