import { isProvenanceEligible } from "../backend/askai/validation.ts";
import { retrieveEligibleChunks } from "../backend/askai/knowledgeRetrieval.ts";
import { createAskV2Route } from "../backend/askai/askV2Handler.ts";
import type {
  ImmutableProvenanceSnapshot,
  RetrievalResult,
  SourceVersionLifecycle,
} from "../backend/askai/contracts.ts";
import {
  QuizParseError,
  parseValidatedQuizArray,
} from "../utils/api/quizParser";

const FIXED_NOW = new Date("2026-12-30T12:00:00.000Z");

function makeProvenance(
  overrides: Partial<ImmutableProvenanceSnapshot> = {}
): ImmutableProvenanceSnapshot {
  return {
    sourceId: "SRC-1",
    title: "Nursing Fundamentals",
    sourceType: "TEXTBOOK",
    chapter: "Fluid and Electrolytes",
    legalClearance: "CLEARED",
    verificationStatus: "PUBLISHED",
    versionLifecycle: "CURRENT",
    ...overrides,
  };
}

function makeChunk(
  chunkId: string,
  text: string,
  provenanceOverrides: Partial<ImmutableProvenanceSnapshot> = {}
): RetrievalResult {
  const provenance = makeProvenance(provenanceOverrides);
  return {
    chunkId,
    sourceId: provenance.sourceId,
    text,
    provenance,
  };
}

describe("Phase 2: backend/askai/validation isProvenanceEligible", () => {
  test("accepts valid CLEARED + PUBLISHED + CURRENT provenance with omitted expiresAt", () => {
    const result = isProvenanceEligible(makeProvenance(), FIXED_NOW);
    expect(result).toEqual({ eligible: true });
  });

  test("accepts valid provenance with future expiresAt", () => {
    const result = isProvenanceEligible(
      makeProvenance({ expiresAt: "2027-01-01T00:00:00.000Z" }),
      FIXED_NOW
    );
    expect(result).toEqual({ eligible: true });
  });

  test("rejects missing provenance", () => {
    const result = isProvenanceEligible(undefined, FIXED_NOW);
    expect(result.eligible).toBe(false);
  });

  test("rejects non-CLEARED legalClearance", () => {
    for (const legalClearance of ["PENDING", "RESTRICTED", "DENIED"] as const) {
      const result = isProvenanceEligible(
        makeProvenance({ legalClearance }),
        FIXED_NOW
      );
      expect(result.eligible).toBe(false);
    }
  });

  test("rejects non-PUBLISHED verificationStatus", () => {
    for (const verificationStatus of [
      "REVIEW_REQUIRED",
      "HUMAN_VERIFIED",
      "REJECTED",
      "STALE",
      "AI_GENERATED",
    ] as const) {
      const result = isProvenanceEligible(
        makeProvenance({ verificationStatus }),
        FIXED_NOW
      );
      expect(result.eligible).toBe(false);
    }
  });

  test("rejects non-CURRENT versionLifecycle values", () => {
    const lifecycles: SourceVersionLifecycle[] = [
      "SUPERSEDED",
      "UNDER_REVIEW",
      "WITHDRAWN",
      "UNKNOWN",
    ];
    for (const versionLifecycle of lifecycles) {
      const result = isProvenanceEligible(
        makeProvenance({ versionLifecycle }),
        FIXED_NOW
      );
      expect(result.eligible).toBe(false);
      expect(result.reason).toContain(versionLifecycle);
    }
  });

  test("rejects expired expiresAt (past or exact boundary)", () => {
    expect(
      isProvenanceEligible(
        makeProvenance({ expiresAt: "2026-12-29T23:59:59.000Z" }),
        FIXED_NOW
      ).eligible
    ).toBe(false);

    expect(
      isProvenanceEligible(
        makeProvenance({ expiresAt: FIXED_NOW.toISOString() }),
        FIXED_NOW
      ).eligible
    ).toBe(false);
  });

  test("rejects invalid expiresAt timestamp", () => {
    const result = isProvenanceEligible(
      makeProvenance({ expiresAt: "not-a-timestamp" }),
      FIXED_NOW
    );
    expect(result.eligible).toBe(false);
  });
});

describe("Phase 2: backend/askai/knowledgeRetrieval retrieveEligibleChunks", () => {
  const corpus: RetrievalResult[] = [
    makeChunk(
      "CHK-EXPIRED",
      "Hyperkalemia cardiac telemetry peaked waves potassium",
      { expiresAt: "2026-01-01T00:00:00.000Z" }
    ),
    makeChunk(
      "CHK-SUPERSEDED",
      "Hyperkalemia cardiac telemetry peaked waves potassium",
      { versionLifecycle: "SUPERSEDED" }
    ),
    makeChunk(
      "CHK-PENDING",
      "Hyperkalemia cardiac telemetry peaked waves potassium",
      { legalClearance: "PENDING" }
    ),
    makeChunk(
      "CHK-LOW",
      "Potassium plays a role in resting membrane potential.",
      { title: "General Physiology", chapter: "Cells" }
    ),
    makeChunk(
      "CHK-HIGH",
      "Hyperkalemia causes peaked T waves and cardiac arrhythmias requiring telemetry.",
      {
        title: "Cardiac Electrolytes",
        chapter: "Hyperkalemia",
        expiresAt: "2027-06-01T00:00:00.000Z",
      }
    ),
    makeChunk(
      "CHK-MID-B",
      "Monitor potassium and cardiac rhythm closely in renal failure.",
      { title: "Renal Nursing", chapter: "Monitoring" }
    ),
    makeChunk(
      "CHK-MID-A",
      "Monitor potassium and cardiac rhythm closely in renal failure.",
      { title: "Renal Nursing", chapter: "Monitoring" }
    ),
  ];

  test("filters out ineligible, superseded, and expired chunks", () => {
    const results = retrieveEligibleChunks(
      "hyperkalemia potassium cardiac",
      corpus,
      { now: FIXED_NOW, topK: 10 }
    );
    const ids = results.map((r) => r.chunkId);
    expect(ids).not.toContain("CHK-EXPIRED");
    expect(ids).not.toContain("CHK-SUPERSEDED");
    expect(ids).not.toContain("CHK-PENDING");
    expect(ids).toEqual(["CHK-HIGH", "CHK-MID-A", "CHK-MID-B", "CHK-LOW"]);
  });

  test("respects topK limit deterministically", () => {
    const results = retrieveEligibleChunks(
      "hyperkalemia potassium cardiac",
      corpus,
      { now: FIXED_NOW, topK: 2 }
    );
    expect(results.map((r) => r.chunkId)).toEqual(["CHK-HIGH", "CHK-MID-A"]);
  });

  test("returns empty array for empty query, stopwords-only query, empty corpus, or topK <= 0", () => {
    expect(retrieveEligibleChunks("", corpus, { now: FIXED_NOW })).toEqual([]);
    expect(retrieveEligibleChunks("the and for with", corpus, { now: FIXED_NOW })).toEqual([]);
    expect(retrieveEligibleChunks("potassium", [], { now: FIXED_NOW })).toEqual([]);
    expect(retrieveEligibleChunks("potassium", corpus, { now: FIXED_NOW, topK: 0 })).toEqual([]);
  });
});

describe("Phase 2: utils/api/quizParser parseValidatedQuizArray", () => {
  const validPayload = [
    {
      question: "Which ECG change is classic for hyperkalemia?",
      options: ["Peaked T waves", "U waves", "Delta waves", "Sawtooth waves"],
      answer: "Peaked T waves",
    },
  ];

  test("parses plain valid JSON array", () => {
    expect(parseValidatedQuizArray(JSON.stringify(validPayload))).toEqual(validPayload);
  });

  test("parses JSON wrapped in markdown code fences", () => {
    const fenced = "```json\n" + JSON.stringify(validPayload, null, 2) + "\n```";
    expect(parseValidatedQuizArray(fenced)).toEqual(validPayload);

    const plainFence = "```\n" + JSON.stringify(validPayload) + "\n```";
    expect(parseValidatedQuizArray(plainFence)).toEqual(validPayload);
  });

  test("throws QuizParseError for empty array or invalid JSON", () => {
    expect(() => parseValidatedQuizArray("[]")).toThrow(QuizParseError);
    expect(() => parseValidatedQuizArray("{ bad json")).toThrow(QuizParseError);
    expect(() => parseValidatedQuizArray("   ")).toThrow(QuizParseError);
  });

  test("throws QuizParseError for missing question, != 4 options, blank option, or mismatched answer", () => {
    expect(() =>
      parseValidatedQuizArray(
        JSON.stringify([{ options: ["A", "B", "C", "D"], answer: "A" }])
      )
    ).toThrow(QuizParseError);

    expect(() =>
      parseValidatedQuizArray(
        JSON.stringify([{ question: "Q?", options: ["A", "B", "C"], answer: "A" }])
      )
    ).toThrow(QuizParseError);

    expect(() =>
      parseValidatedQuizArray(
        JSON.stringify([{ question: "Q?", options: ["A", "   ", "C", "D"], answer: "A" }])
      )
    ).toThrow(QuizParseError);

    expect(() =>
      parseValidatedQuizArray(
        JSON.stringify([{ question: "Q?", options: ["A", "B", "C", "D"], answer: "Z" }])
      )
    ).toThrow(QuizParseError);
  });
});

describe("Phase 2: backend/askai/askV2Handler createAskV2Route", () => {
  const createMocks = (messages: any[], mode: string) => ({
    req: { body: { messages, mode } },
    res: {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    },
    openai: {
      chat: {
        completions: {
          create: jest.fn().mockResolvedValue({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    answer: "Evidence-based summary.",
                    citations: [],
                  }),
                },
              },
            ],
          }),
        },
      },
    },
  });

  test("passes the latest user message query to getRetrievalContext(query)", async () => {
    const getRetrievalContext = jest.fn(() => []);
    const { req, res, openai } = createMocks(
      [
        { role: "user", content: "First question" },
        { role: "assistant", content: "First answer" },
        { role: "user", content: "Latest hyperkalemia management query" },
        { role: "assistant", content: "Thinking..." },
      ],
      "summary"
    );

    const handler = createAskV2Route(openai as any, getRetrievalContext);
    await handler(req, res);

    expect(getRetrievalContext).toHaveBeenCalledTimes(1);
    expect(getRetrievalContext).toHaveBeenCalledWith("Latest hyperkalemia management query");
  });

  test.each(["clinicalReference", "quiz"])(
    "returns SAFETY_REFUSAL in %s mode when retrieved chunk is expired",
    async (mode) => {
      const expiredChunk = makeChunk("CHK-EXP", "Clinical guidance text", {
        expiresAt: "2020-01-01T00:00:00.000Z",
      });
      const { req, res, openai } = createMocks(
        [{ role: "user", content: "Give clinical guidance" }],
        mode
      );

      const handler = createAskV2Route(openai as any, () => [expiredChunk]);
      await handler(req, res);

      expect(openai.chat.completions.create).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          completionStatus: "SAFETY_REFUSAL",
          isComplete: false,
          citations: [],
          evidenceState: expect.objectContaining({
            missingEvidence: true,
            safetyState: "UNSAFE",
          }),
        })
      );
    }
  );

  test.each(["clinicalReference", "quiz"])(
    "returns SAFETY_REFUSAL in %s mode when retrieved chunk is SUPERSEDED",
    async (mode) => {
      const supersededChunk = makeChunk("CHK-SUP", "Superseded guidance text", {
        versionLifecycle: "SUPERSEDED",
      });
      const { req, res, openai } = createMocks(
        [{ role: "user", content: "Give clinical guidance" }],
        mode
      );

      const handler = createAskV2Route(openai as any, () => [supersededChunk]);
      await handler(req, res);

      expect(openai.chat.completions.create).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          completionStatus: "SAFETY_REFUSAL",
          isComplete: false,
          citations: [],
          evidenceState: expect.objectContaining({
            missingEvidence: true,
            safetyState: "UNSAFE",
          }),
        })
      );
    }
  );
});
