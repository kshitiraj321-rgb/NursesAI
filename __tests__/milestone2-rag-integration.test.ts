import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { analyzeNorcetDataset, type SourceQuestionInput } from "../backend/norcet/patternEngine";
import {
  isGovernanceCompliantForReview,
  runEvidenceBackedNorcetGeneration,
} from "../backend/norcet/evidenceBackedPipeline";
import { ingestOfflineManifest } from "../backend/rag/offlineDocumentIngestor";
import { createFileKnowledgeStore, type KnowledgeStore } from "../backend/rag/knowledgeStore";
import type { IndexedChunk } from "../backend/rag/hybridRetriever";

const REAL_QUESTIONS = JSON.parse(
  fs.readFileSync(path.resolve("data/practice/questions.json"), "utf8")
) as SourceQuestionInput[];
const PROFILE = analyzeNorcetDataset(REAL_QUESTIONS, { analyzedAt: "2026-12-31T00:00:00.000Z" });
const EXISTING_TEXTS = REAL_QUESTIONS.map((q) => String(q.questionText || ""));

function makeSyntheticChunk(overrides: Partial<IndexedChunk> = {}): IndexedChunk {
  return {
    chunkId: "SYNTH_CHK_1",
    documentId: "synth_doc_1",
    sourceId: "SRC_NCBI_PUBMED",
    sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/000000/",
    organization: "SYNTHETIC_TEST_FIXTURE",
    title: "Synthetic Hand Hygiene Guideline",
    text: "Alcohol-based hand rub is recommended for routine hand antisepsis when hands are not visibly soiled.",
    retrievedAt: "2026-12-31T00:00:00.000Z",
    documentVersion: "v-synth",
    contentType: "guideline",
    licenseClassification: "SYNTHETIC_TEST",
    legalClearance: "CLEARED",
    verificationStatus: "PUBLISHED",
    versionLifecycle: "CURRENT",
    chunkIndex: 0,
    totalChunks: 1,
    contentHash: "synth_hash_1",
    expiresAt: "2027-12-31T00:00:00.000Z",
    ...overrides,
  };
}

function makeMockOpenAI(questions: Record<string, unknown>[]) {
  return {
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content: JSON.stringify({ questions }) } }],
        }),
      },
    },
  };
}

describe("Milestone 2 — Pattern Engine + RAG Integration & Governance", () => {
  it("generates governed REVIEW_REQUIRED items from Pattern Profile + approved (synthetic) evidence", async () => {
    const client = makeMockOpenAI([
      {
        questionText:
          "During ward rounds with visibly clean hands, which hand hygiene action is recommended before medication preparation?",
        options: [
          "Apply alcohol-based hand rub",
          "Wash with dry sterile gauze",
          "Use sterile gloves without hygiene",
          "Skip hand hygiene entirely",
        ],
        correctOptionIndex: 0,
        explanation:
          "Routine hand antisepsis using alcohol-based hand rub is recommended when hands are not visibly soiled.",
        incorrectOptionExplanations: [
          { optionIndex: 1, explanation: "Dry gauze does not reduce microbial burden." },
          { optionIndex: 2, explanation: "Gloves never replace hand hygiene." },
          { optionIndex: 3, explanation: "Skipping hand hygiene increases transmission risk." },
        ],
      },
    ]);

    const out = await runEvidenceBackedNorcetGeneration(client, {
      patternProfile: PROFILE,
      target: {
        subjectId: "subj_fundamentals_of_nursing",
        topicId: "topic_infection_control",
        conceptId: "concept_hand_hygiene",
        query: "alcohol hand rub routine antisepsis",
      },
      knowledgeIndex: [makeSyntheticChunk()],
      existingQuestionTexts: EXISTING_TEXTS,
      count: 1,
    });

    expect(out.status).toBe("GENERATED_FOR_REVIEW");
    expect(out.acceptedForReview).toHaveLength(1);
    expect(out.rejected).toHaveLength(0);
    expect(out.governanceGuarantee).toEqual({
      origin: "AI_GENERATED",
      verificationStatus: "REVIEW_REQUIRED",
      published: false,
    });
    expect(out.answerPositionDistribution["0"]).toBe(1);
  });

  it("refuses generation safely when only REVIEW_REQUIRED chunks exist (insufficient evidence)", async () => {
    const unreviewed = makeSyntheticChunk({ verificationStatus: "REVIEW_REQUIRED" });
    const client = makeMockOpenAI([]);
    const out = await runEvidenceBackedNorcetGeneration(client, {
      patternProfile: PROFILE,
      target: {
        subjectId: "subj_fundamentals_of_nursing",
        topicId: "topic_infection_control",
        conceptId: "concept_hand_hygiene",
        query: "alcohol hand rub routine antisepsis",
      },
      knowledgeIndex: [unreviewed],
      existingQuestionTexts: EXISTING_TEXTS,
    });

    expect(out.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(out.acceptedForReview).toHaveLength(0);
    expect(out.retrieval.excludedCount).toBe(1);
  });

  it("surfaces conflicting evidence across independent sources", async () => {
    const client = makeMockOpenAI([
      {
        questionText:
          "A clinician reviews conflicting hand hygiene statements regarding spore-forming pathogens. Which rationale is safest?",
        options: [
          "Acknowledge both source perspectives and dates",
          "Ignore the newer guideline silently",
          "Skip hand hygiene completely",
          "Rely on memory without evidence",
        ],
        correctOptionIndex: 0,
        explanation:
          "When guidelines conflict across sources, reviewers must surface both perspectives with provenance.",
        incorrectOptionExplanations: [
          { optionIndex: 1, explanation: "Silently ignoring updates risks outdated care." },
          { optionIndex: 2, explanation: "Skipping hygiene compromises patient safety." },
          { optionIndex: 3, explanation: "Clinical guidance requires traceable evidence." },
        ],
      },
    ]);

    const out = await runEvidenceBackedNorcetGeneration(client, {
      patternProfile: PROFILE,
      target: {
        subjectId: "subj_fundamentals_of_nursing",
        topicId: "topic_infection_control",
        conceptId: "concept_hand_hygiene",
        query: "alcohol hand rub",
      },
      knowledgeIndex: [
        makeSyntheticChunk({
          chunkId: "C_PRO",
          sourceId: "SRC_WHO",
          text: "Alcohol hand rub is recommended for routine hand hygiene.",
        }),
        makeSyntheticChunk({
          chunkId: "C_CON",
          sourceId: "SRC_CDC",
          text: "Alcohol hand rub is contraindicated when hands are visibly soiled.",
        }),
      ],
      existingQuestionTexts: EXISTING_TEXTS,
    });

    expect(out.retrieval.potentialConflict).toBe(true);
    expect(out.retrieval.conflictNote).toContain("conflicting guidance");
  });

  it("rejects exact duplicate against 227-Q bank and rejects malformed distractor schema", async () => {
    const client = makeMockOpenAI([
      {
        questionText: EXISTING_TEXTS[0],
        options: ["A1", "B1", "C1", "D1"],
        correctOptionIndex: 0,
        explanation: "Duplicate stem test explanation exceeding minimum length.",
        incorrectOptionExplanations: [
          { optionIndex: 1, explanation: "Incorrect option explanation 1." },
          { optionIndex: 2, explanation: "Incorrect option explanation 2." },
          { optionIndex: 3, explanation: "Incorrect option explanation 3." },
        ],
      },
      {
        questionText:
          "When assessing routine hand antisepsis before dressing change, which option is invalid schema?",
        options: ["Opt A", "Opt B", "Opt C", "Opt D"],
        correctOptionIndex: 0,
        explanation: "Valid explanation length for testing distractor schema rejection.",
        incorrectOptionExplanations: [{ optionIndex: 0, explanation: "Wrong index pointing at answer." }],
      },
    ]);

    const out = await runEvidenceBackedNorcetGeneration(client, {
      patternProfile: PROFILE,
      target: {
        subjectId: "subj_fundamentals_of_nursing",
        topicId: "topic_infection_control",
        conceptId: "concept_hand_hygiene",
        query: "alcohol hand rub",
      },
      knowledgeIndex: [makeSyntheticChunk()],
      existingQuestionTexts: EXISTING_TEXTS,
      count: 2,
    });

    expect(out.acceptedForReview).toHaveLength(0);
    expect(out.rejected).toHaveLength(2);
    expect(out.rejected[0].validation.errors.some((e) => e.includes("Near-duplicate"))).toBe(true);
    expect(out.rejected[1].validation.errors.some((e) => e.includes("exactly 3"))).toBe(true);
  });

  it("blocks items missing citations from governance review compliance", () => {
    expect(
      isGovernanceCompliantForReview({
        candidate: {
          id: "g1",
          origin: "AI_GENERATED",
          questionText: "Sample text",
          options: ["A", "B", "C", "D"],
          correctOptionIndex: 0,
          explanation: "Sample explanation long enough.",
          incorrectOptionExplanations: [],
          subjectId: "s",
          topicId: "t",
          conceptId: "c",
          difficulty: "MODERATE",
          cognitiveLevel: "RECALL",
          questionFormat: "DIRECT_FACTUAL",
          sourceReferences: [],
          modelVersion: "m",
          promptVersion: "p",
          meta: { verificationStatus: "REVIEW_REQUIRED", published: false },
        },
        validation: { valid: true, errors: [], maxDuplicateSimilarity: 0 },
      })
    ).toBe(false);
  });

  it("ingests offline manifests as REVIEW_REQUIRED and propagates persistence failures loudly", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nurseai-off-"));
    try {
      const manifestPath = path.join(tmpDir, "manifest.json");
      fs.writeFileSync(
        manifestPath,
        JSON.stringify([
          {
            documentId: "offline_doc_1",
            sourceId: "SRC_NCBI_PUBMED",
            sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/999999/",
            title: "Offline Synthetic Nursing Note",
            licenseClassification: "INTERNAL_SYNTHETIC_TEST",
            legalClearance: "CLEARED",
            contentType: "guideline",
            text: "Standard precautions apply to all patients regardless of suspected infection status.",
          },
          {
            documentId: "offline_bad_src",
            sourceId: "SRC_UNKNOWN",
            sourceUrl: "https://example.org",
            title: "Bad Source",
            licenseClassification: "NONE",
            legalClearance: "RESTRICTED",
            contentType: "guideline",
            text: "Should be rejected.",
          },
        ])
      );

      const store = createFileKnowledgeStore(path.join(tmpDir, "store.json"));
      const res = ingestOfflineManifest(manifestPath, store);
      expect(res.status).toBe("PARTIAL_FAILURE");
      expect(res.ingestedDocuments).toBe(1);
      expect(res.rejectedDocuments).toBe(1);
      expect(res.reviewStatus).toBe("REVIEW_REQUIRED");

      // Duplicate re-ingest skips cleanly
      const dup = ingestOfflineManifest(manifestPath, store);
      expect(dup.duplicateDocuments).toBe(1);

      // Persistence failure throws explicitly (never silent success)
      const failingStore: KnowledgeStore = {
        ...store,
        save() {
          throw new Error("DISK_FULL");
        },
      };
      expect(() => ingestOfflineManifest(manifestPath, failingStore)).toThrow("DISK_FULL");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
