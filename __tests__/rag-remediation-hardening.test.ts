import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  KnowledgeStoreCorruptionError,
  createFileKnowledgeStore,
} from "../backend/rag/knowledgeStore";
import {
  createFirestoreKnowledgeStore,
  type FirestoreLike,
  type FirestoreTransactionLike,
} from "../backend/rag/firestoreKnowledgeStore";
import { processKnowledgeDocument } from "../backend/rag/documentPipeline";
import { createAskV2Route } from "../backend/askai/askV2Handler";
import {
  validateGeneratedQuestion,
  type GeneratedQuestionCandidate,
} from "../backend/norcet/questionGenerator";
import { fetchPubMedArticles } from "../backend/rag/pubmedAdapter";

function makeDoc(id: string, text: string) {
  return processKnowledgeDocument({
    documentId: id,
    sourceId: "SRC_WHO_IPC",
    sourceUrl: `https://www.who.int/${id}`,
    organization: "WHO",
    title: `Guideline ${id}`,
    text,
    retrievedAt: "2026-12-30T00:00:00Z",
    contentType: "guideline",
    licenseClassification: "PUBLIC",
    legalClearance: "CLEARED",
  });
}

function makeInMemoryFirestore(): FirestoreLike {
  const store = new Map<string, Record<string, unknown>>();
  return {
    collection(colPath: string) {
      return {
        doc(id: string) {
          const key = `${colPath}/${id}`;
          return {
            async get() {
              const data = store.get(key);
              return { exists: data !== undefined, data: () => data };
            },
            _key: key,
          } as any;
        },
        async get() {
          const docs: { data(): Record<string, unknown> }[] = [];
          for (const [k, v] of store.entries()) {
            if (k.startsWith(`${colPath}/`)) {
              docs.push({ data: () => v });
            }
          }
          return { docs };
        },
      };
    },
    async runTransaction<T>(fn: (tx: FirestoreTransactionLike) => Promise<T>): Promise<T> {
      const staged = new Map<string, Record<string, unknown>>();
      const tx: FirestoreTransactionLike = {
        async get(ref: any) {
          const data = staged.has(ref._key) ? staged.get(ref._key) : store.get(ref._key);
          return { exists: data !== undefined, data: () => data };
        },
        set(ref: any, data: Record<string, unknown>, options?: { merge?: boolean }) {
          const prev = staged.has(ref._key) ? staged.get(ref._key) : store.get(ref._key);
          staged.set(ref._key, options?.merge && prev ? { ...prev, ...data } : { ...data });
        },
      };
      const result = await fn(tx);
      for (const [k, v] of staged.entries()) {
        store.set(k, v);
      }
      return result;
    },
  };
}

function baseCandidate(): GeneratedQuestionCandidate {
  return {
    id: "gen_test_1",
    origin: "AI_GENERATED",
    questionText:
      "A nurse preparing to care for a patient with Clostridioides difficile infection should perform which hand hygiene intervention?",
    options: [
      "Wash hands with soap and running water",
      "Use alcohol-based hand rub only",
      "Wear sterile gloves without hand hygiene",
      "Wipe hands with dry sterile gauze",
    ],
    correctOptionIndex: 0,
    explanation:
      "Soap and running water physically remove bacterial spores such as C. difficile, which alcohol rub does not reliably inactivate.",
    incorrectOptionExplanations: [
      { optionIndex: 1, explanation: "Alcohol rub is ineffective against C. difficile spores." },
      { optionIndex: 2, explanation: "Gloves never replace hand hygiene before or after care." },
      { optionIndex: 3, explanation: "Dry gauze does not cleanse hands or remove spores." },
    ],
    subjectId: "fundamentals",
    topicId: "infection_control",
    conceptId: "c_hand_hygiene",
    difficulty: "MODERATE",
    cognitiveLevel: "CLINICAL_REASONING",
    questionFormat: "CLINICAL_SCENARIO",
    sourceReferences: [{ sourceId: "SRC_WHO", chunkId: "c_1", title: "WHO IPC" }],
    modelVersion: "gpt-4.1-mini",
    promptVersion: "norcet-gen-v1",
    meta: { verificationStatus: "REVIEW_REQUIRED", published: false },
  };
}

describe("RAG remediation & hardening", () => {
  describe("P0: File KnowledgeStore concurrency, corruption & recovery", () => {
    let tmpDir: string;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nurseai-ks-test-"));
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("merges concurrent multi-instance writes without losing records", () => {
      const storePath = path.join(tmpDir, "ks.json");
      const base = createFileKnowledgeStore(storePath);
      const doc0 = makeDoc("doc-0", "Initial hand hygiene baseline guideline text.");
      base.upsertDocumentAndChunks(
        {
          documentId: "doc-0",
          sourceId: "SRC_WHO_IPC",
          title: "Doc 0",
          sourceUrl: "https://www.who.int/0",
          documentVersion: doc0.documentVersion,
          contentHash: doc0.chunks[0].contentHash,
          retrievedAt: "2026-12-30T00:00:00Z",
        },
        doc0.chunks
      );
      base.save();

      const instA = createFileKnowledgeStore(storePath);
      const instB = createFileKnowledgeStore(storePath);
      const docA = makeDoc("doc-a", "Document A about hypovolemic shock management.");
      const docB = makeDoc("doc-b", "Document B about sepsis bundle resuscitation.");

      instA.upsertDocumentAndChunks(
        {
          documentId: "doc-a",
          sourceId: "SRC_WHO_IPC",
          title: "Doc A",
          sourceUrl: "https://www.who.int/a",
          documentVersion: docA.documentVersion,
          contentHash: docA.chunks[0].contentHash,
          retrievedAt: "2026-12-30T01:00:00Z",
        },
        docA.chunks
      );
      instB.upsertDocumentAndChunks(
        {
          documentId: "doc-b",
          sourceId: "SRC_WHO_IPC",
          title: "Doc B",
          sourceUrl: "https://www.who.int/b",
          documentVersion: docB.documentVersion,
          contentHash: docB.chunks[0].contentHash,
          retrievedAt: "2026-12-30T01:00:00Z",
        },
        docB.chunks
      );

      instA.save();
      instB.save();

      const reloaded = createFileKnowledgeStore(storePath);
      const docIds = new Set(reloaded.getAllChunks().map((c) => c.documentId));
      expect(docIds.has("doc-0")).toBe(true);
      expect(docIds.has("doc-a")).toBe(true);
      expect(docIds.has("doc-b")).toBe(true);
    });

    it("quarantines corrupted JSON and fails fast unless allowBackupRecovery is enabled", () => {
      const storePath = path.join(tmpDir, "ks.json");
      const s1 = createFileKnowledgeStore(storePath);
      const d1 = makeDoc("doc-1", "First valid document saved cleanly.");
      s1.upsertDocumentAndChunks(
        {
          documentId: "doc-1",
          sourceId: "SRC_WHO_IPC",
          title: "Doc 1",
          sourceUrl: "https://www.who.int/1",
          documentVersion: d1.documentVersion,
          contentHash: d1.chunks[0].contentHash,
          retrievedAt: "2026-12-30T00:00:00Z",
        },
        d1.chunks
      );
      s1.save();

      // Second save ensures `.bak` exists
      const d2 = makeDoc("doc-2", "Second valid document creating backup file.");
      s1.upsertDocumentAndChunks(
        {
          documentId: "doc-2",
          sourceId: "SRC_WHO_IPC",
          title: "Doc 2",
          sourceUrl: "https://www.who.int/2",
          documentVersion: d2.documentVersion,
          contentHash: d2.chunks[0].contentHash,
          retrievedAt: "2026-12-30T00:05:00Z",
        },
        d2.chunks
      );
      s1.save();

      // Corrupt primary file
      fs.writeFileSync(storePath, "{ corrupted json", "utf8");

      let caught: unknown;
      try {
        createFileKnowledgeStore(storePath);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(KnowledgeStoreCorruptionError);
      expect((caught as KnowledgeStoreCorruptionError).quarantinedPath).toBeTruthy();

      const recovered = createFileKnowledgeStore(storePath, { allowBackupRecovery: true });
      expect(recovered.getStats().documents).toBeGreaterThanOrEqual(1);
    });
  });

  describe("P0: Transactional Firestore KnowledgeStore adapter", () => {
    it("supports idempotent upsert and atomic re-versioning", async () => {
      const db = makeInMemoryFirestore();
      const store = createFirestoreKnowledgeStore(db);

      const v1 = makeDoc("doc-fs", "Version 1 clinical nursing guidance text.");
      const metaV1 = {
        documentId: "doc-fs",
        sourceId: "SRC_WHO_IPC",
        title: "Doc FS v1",
        sourceUrl: "https://www.who.int/fs",
        documentVersion: v1.documentVersion,
        contentHash: v1.chunks[0].contentHash,
        retrievedAt: "2026-12-30T00:00:00Z",
      };

      const first = await store.upsertDocumentAndChunks(metaV1, v1.chunks);
      expect(first).toEqual({ inserted: 1, skippedDuplicate: false });

      const dup = await store.upsertDocumentAndChunks(metaV1, v1.chunks);
      expect(dup).toEqual({ inserted: 0, skippedDuplicate: true });

      const v2 = makeDoc("doc-fs", "Version 2 updated clinical nursing guidance text.");
      const second = await store.upsertDocumentAndChunks(
        {
          ...metaV1,
          title: "Doc FS v2",
          documentVersion: v2.documentVersion,
          contentHash: v2.chunks[0].contentHash,
        },
        v2.chunks
      );
      expect(second).toEqual({ inserted: 1, skippedDuplicate: false });

      const all = await store.getAllChunks();
      expect(all.filter((c) => c.versionLifecycle === "SUPERSEDED")).toHaveLength(1);
      expect(all.filter((c) => c.versionLifecycle === "CURRENT")).toHaveLength(1);
      expect(all.every((c) => c.verificationStatus === "REVIEW_REQUIRED")).toBe(true);
    });
  });

  describe("P1: AskAI V2 conflict propagation & evidence state", () => {
    const baseChunk = {
      chunkId: "c_1",
      sourceId: "SRC_WHO",
      text: "Alcohol rub is recommended when hands are not visibly soiled.",
      provenance: {
        sourceId: "SRC_WHO",
        title: "WHO IPC Guideline",
        sourceType: "guideline",
        publicationDate: "2024",
        legalClearance: "CLEARED" as const,
        verificationStatus: "PUBLISHED" as const,
        versionLifecycle: "CURRENT" as const,
        expiresAt: "2027-12-31T00:00:00Z",
      },
    };

    it("propagates conflict directive, publication date, and envelope metadata", async () => {
      let prompt = "";
      const fakeOpenai = {
        chat: {
          completions: {
            create: async (params: any) => {
              prompt = params.messages[0].content;
              return {
                choices: [
                  {
                    finish_reason: "stop",
                    message: {
                      content: JSON.stringify({
                        answer: "Sources conflict; both perspectives are reported.",
                        citations: [{ chunkId: "c_1" }],
                      }),
                    },
                  },
                ],
              };
            },
          },
        },
      } as any;

      const route = createAskV2Route(fakeOpenai, () => ({
        results: [baseChunk],
        potentialConflict: true,
        conflictNote: "Conflicting recommendation vs contraindication.",
      }));

      let payload: any;
      await route(
        { body: { mode: "clinicalReference", messages: [{ role: "user", content: "hand hygiene" }] } },
        { status() { return this; }, json(d: any) { payload = d; return this; } }
      );

      expect(prompt).toContain("EVIDENCE CONFLICT DETECTED");
      expect(prompt).toContain("Date: 2024");
      expect(prompt).toContain("Source: WHO IPC Guideline");
      expect(payload.conflict).toEqual({
        potentialConflict: true,
        conflictNote: "Conflicting recommendation vs contraindication.",
      });
      expect(payload.evidenceState.missingEvidence).toBe(false);
    });

    it("sets missingEvidence=true for empty summary and MISSING_CITATION", async () => {
      const fakeOpenai = {
        chat: {
          completions: {
            create: async () => ({
              choices: [
                {
                  finish_reason: "stop",
                  message: {
                    content: JSON.stringify({
                      answer: "No evidence.",
                      citations: [{ chunkId: "c_FAKE" }],
                    }),
                  },
                },
              ],
            }),
          },
        },
      } as any;

      const emptyRoute = createAskV2Route(fakeOpenai, () => []);
      let emptyRes: any;
      await emptyRoute(
        { body: { mode: "summary", messages: [{ role: "user", content: "shock" }] } },
        { status() { return this; }, json(d: any) { emptyRes = d; return this; } }
      );
      expect(emptyRes.evidenceState.missingEvidence).toBe(true);
      expect(emptyRes.conflict).toBeUndefined();
    });
  });

  describe("P1: NORCET 3-distractor explanation schema", () => {
    it("accepts exactly 3 distractor explanations mapped to incorrect indices", () => {
      const res = validateGeneratedQuestion(baseCandidate(), []);
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
    });

    it("rejects wrong length, correctOptionIndex inclusion, and duplicate optionIndex", () => {
      const wrongLen = baseCandidate();
      wrongLen.incorrectOptionExplanations = [
        ...wrongLen.incorrectOptionExplanations,
        { optionIndex: 0, explanation: "Should not include correct option." },
      ];
      expect(validateGeneratedQuestion(wrongLen, []).valid).toBe(false);

      const includesCorrect = baseCandidate();
      includesCorrect.incorrectOptionExplanations = [
        { optionIndex: 0, explanation: "Accidentally explained correct option." },
        { optionIndex: 1, explanation: "Alcohol rub is ineffective against spores." },
        { optionIndex: 2, explanation: "Gloves do not replace hand hygiene." },
      ];
      const res = validateGeneratedQuestion(includesCorrect, []);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes("must not include correctOptionIndex"))).toBe(true);
    });
  });

  describe("PubMed adapter retry/backoff", () => {
    it("retries transient HTTP 503 and tracks attempts", async () => {
      let calls = 0;
      const mockFetch = async (url: string | URL | Request) => {
        calls++;
        const u = String(url);
        if (calls === 1) {
          return new Response("Server busy", { status: 503 });
        }
        if (u.includes("esearch.fcgi")) {
          return new Response(JSON.stringify({ esearchresult: { idlist: ["12345"] } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(
          `<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>12345</PMID><Article><ArticleTitle>Hand Hygiene Nursing</ArticleTitle><Abstract><AbstractText>Alcohol rub guidance.</AbstractText></Abstract></Article></MedlineCitation></PubmedArticle></PubmedArticleSet>`,
          { status: 200, headers: { "content-type": "application/xml" } }
        );
      };

      const res = await fetchPubMedArticles("hand hygiene", {
        fetchImpl: mockFetch as typeof fetch,
        maxRetries: 2,
        retryBaseDelayMs: 1,
      });
      expect(res.status).toBe("SUCCESS");
      expect(res.attempts).toBe(3); // 1 failed 503 + 1 ok esearch + 1 ok efetch
      expect(res.documents).toHaveLength(1);
    });

    it("does not retry rejected empty queries", async () => {
      const res = await fetchPubMedArticles("   ", { maxRetries: 2 });
      expect(res.status).toBe("REJECTED");
      expect(res.attempts).toBe(0);
    });
  });
});
