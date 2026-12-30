import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createFileKnowledgeStore } from "../backend/rag/knowledgeStore";
import { computeContentHash, processKnowledgeDocument } from "../backend/rag/documentPipeline";
import { getSourceById } from "../backend/rag/sourceRegistry";
import { retrieveHybrid } from "../backend/rag/hybridRetriever";
import { generateOriginalNorcetQuestions } from "../backend/norcet/generationPipeline";

describe("RAG & NORCET End-to-End Integration", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nurseai-rag-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("persists source, document, versioned chunks, and deduplicates across reloads", () => {
    const storePath = path.join(tmpDir, "knowledge-store.json");
    const store = createFileKnowledgeStore(storePath);
    const pubmed = getSourceById("SRC_NCBI_PUBMED")!;
    store.upsertSource(pubmed);

    const rawDoc = {
      documentId: "pubmed_12345",
      sourceId: pubmed.sourceId,
      sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/12345/",
      organization: pubmed.organization,
      title: "Hand Hygiene in Critical Care Nursing",
      text: "Alcohol-based hand rub reduces healthcare-associated infections in ICU settings.",
      retrievedAt: "2026-12-30T12:00:00.000Z",
      contentType: "abstract/pubmed",
      subject: "Fundamentals of Nursing",
      licenseClassification: "NCBI_EUTILITIES_METADATA_ABSTRACT",
      legalClearance: "CLEARED" as const,
    };

    const processed = processKnowledgeDocument(rawDoc, store.getDocumentHashes());
    expect(processed.chunks).toHaveLength(1);
    const contentHash = computeContentHash(rawDoc.text);

    const firstWrite = store.upsertDocumentAndChunks(
      {
        documentId: rawDoc.documentId,
        sourceId: rawDoc.sourceId,
        title: rawDoc.title,
        sourceUrl: rawDoc.sourceUrl,
        documentVersion: processed.documentVersion,
        contentHash,
        retrievedAt: rawDoc.retrievedAt,
      },
      processed.chunks
    );
    expect(firstWrite.skippedDuplicate).toBe(false);
    expect(firstWrite.inserted).toBe(1);
    store.save();

    // Reload from disk and verify idempotency
    const reloaded = createFileKnowledgeStore(storePath);
    expect(reloaded.getStats()).toEqual({ sources: 1, documents: 1, chunks: 1 });

    const dupWrite = reloaded.upsertDocumentAndChunks(
      {
        documentId: rawDoc.documentId,
        sourceId: rawDoc.sourceId,
        title: rawDoc.title,
        sourceUrl: rawDoc.sourceUrl,
        documentVersion: processed.documentVersion,
        contentHash,
        retrievedAt: rawDoc.retrievedAt,
      },
      processed.chunks
    );
    expect(dupWrite.skippedDuplicate).toBe(true);
    expect(dupWrite.inserted).toBe(0);

    // Unreviewed chunk must NOT be returned in production retrieval mode
    const hidden = retrieveHybrid("hand hygiene ICU", reloaded.getAllChunks(), {
      includeReviewRequired: false,
    });
    expect(hidden.results).toHaveLength(0);
    expect(hidden.excludedCount).toBe(1);
  });

  test("re-versioning marks prior document chunks SUPERSEDED", () => {
    const storePath = path.join(tmpDir, "reversion.json");
    const store = createFileKnowledgeStore(storePath);
    const pubmed = getSourceById("SRC_NCBI_PUBMED")!;

    const v1 = processKnowledgeDocument({
      documentId: "pubmed_99",
      sourceId: pubmed.sourceId,
      sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/99/",
      organization: pubmed.organization,
      title: "Guideline v1",
      text: "Original protocol recommendation version one.",
      retrievedAt: "2026-12-30T10:00:00.000Z",
      contentType: "abstract/pubmed",
      licenseClassification: "NCBI",
      legalClearance: "CLEARED",
    });
    store.upsertDocumentAndChunks(
      {
        documentId: "pubmed_99",
        sourceId: pubmed.sourceId,
        title: "Guideline v1",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/99/",
        documentVersion: v1.documentVersion,
        contentHash: "hash_v1",
        retrievedAt: "2026-12-30T10:00:00.000Z",
      },
      v1.chunks
    );

    const v2 = processKnowledgeDocument({
      documentId: "pubmed_99",
      sourceId: pubmed.sourceId,
      sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/99/",
      organization: pubmed.organization,
      title: "Guideline v2",
      text: "Updated protocol recommendation version two.",
      retrievedAt: "2026-12-30T11:00:00.000Z",
      contentType: "abstract/pubmed",
      licenseClassification: "NCBI",
      legalClearance: "CLEARED",
    });
    store.upsertDocumentAndChunks(
      {
        documentId: "pubmed_99",
        sourceId: pubmed.sourceId,
        title: "Guideline v2",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/99/",
        documentVersion: v2.documentVersion,
        contentHash: "hash_v2",
        retrievedAt: "2026-12-30T11:00:00.000Z",
      },
      v2.chunks
    );

    const all = store.getAllChunks();
    expect(all.filter((c) => c.versionLifecycle === "SUPERSEDED")).toHaveLength(1);
    expect(all.filter((c) => c.versionLifecycle === "CURRENT")).toHaveLength(1);
  });

  test("generateOriginalNorcetQuestions accepts original grounded item, rejects near-duplicate PYQ copy, keeps REVIEW_REQUIRED", async () => {
    const existingPyq = "Which vaccine can be frozen safely in cold chain storage?";
    const mockOpenAI = {
      chat: {
        completions: {
          create: jest.fn(async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    questions: [
                      {
                        questionText: existingPyq,
                        options: ["BCG", "OPV", "MMR", "DPT"],
                        correctOptionIndex: 2,
                        explanation: "MMR is freeze-dried and may be stored frozen according to guideline.",
                        incorrectOptionExplanations: [
                          { optionIndex: 0, explanation: "BCG is not the duplicate test answer." },
                          { optionIndex: 1, explanation: "OPV is not the duplicate test answer." },
                          { optionIndex: 3, explanation: "DPT is freeze-sensitive and must not freeze." },
                        ],
                      },
                      {
                        questionText:
                          "During ICU rounds, a nurse prioritizes alcohol-based hand rub over soap and water for which clinical scenario?",
                        options: [
                          "Before inserting a central line when hands are visibly clean",
                          "After exposure to C. difficile spores",
                          "When hands are visibly soiled with blood",
                          "After caring for a patient with infectious diarrhea",
                        ],
                        correctOptionIndex: 0,
                        explanation:
                          "Alcohol-based hand rub is preferred when hands are not visibly soiled and spore-forming pathogens are not suspected.",
                        incorrectOptionExplanations: [
                          { optionIndex: 1, explanation: "Requires soap and water for spores." },
                          { optionIndex: 2, explanation: "Visible soil requires soap and water." },
                          { optionIndex: 3, explanation: "Soap and water preferred for infectious diarrhea." },
                        ],
                      },
                    ],
                  }),
                },
              },
            ],
          })),
        },
      },
    };

    const result = await generateOriginalNorcetQuestions(mockOpenAI, {
      subjectId: "subj_fundamentals_of_nursing",
      topicId: "topic_infection_control",
      conceptId: "concept_hand_hygiene",
      difficulty: "MODERATE",
      cognitiveLevel: "APPLICATION",
      questionFormat: "CLINICAL_SCENARIO",
      count: 2,
      evidenceChunks: [
        {
          sourceId: "SRC_NCBI_PUBMED",
          chunkId: "chk_1",
          title: "Hand Hygiene Guideline",
          text: "Alcohol-based hand rub is preferred for routine antisepsis when hands are not visibly soiled.",
        },
      ],
      existingQuestionTexts: [existingPyq],
    });

    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].validation.errors[0]).toContain("Near-duplicate");
    expect(result.acceptedForReview).toHaveLength(1);
    expect(result.acceptedForReview[0].candidate.origin).toBe("AI_GENERATED");
    expect(result.acceptedForReview[0].candidate.meta.verificationStatus).toBe("REVIEW_REQUIRED");
    expect(result.acceptedForReview[0].candidate.meta.published).toBe(false);
  });
});
