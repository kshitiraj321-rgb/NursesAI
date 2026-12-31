import * as fs from "fs";
import * as path from "path";

interface Subject {
  id: string;
  name: string;
  topicIds: string[];
}

interface Topic {
  id: string;
  subjectId: string;
  name: string;
  conceptIds: string[];
}

interface Concept {
  id: string;
  topicId: string;
  subjectId: string;
  type: string;
}

interface PracticeQuestion {
  id: string;
  subjectId: string;
  topicId: string;
  conceptId: string;
  mode: string;
  questionText: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  meta: Record<string, unknown>;
}

interface AuditEntry {
  questionId: string;
  subjectId: string;
  oldSubjectId?: string;
  oldTopicId: string;
  newTopicId: string;
  oldConceptId: string;
  newConceptId: string;
  reason: string;
}

const SUBJECTS_PATH = path.resolve("data/knowledge/subjects.json");
const TOPICS_PATH = path.resolve("data/knowledge/topics.json");
const CONCEPTS_PATH = path.resolve("data/knowledge/concepts.json");
const QUESTIONS_PATH = path.resolve("data/practice/questions.json");
const AUDIT_PATH = path.resolve("data/practice/QUESTION_MAPPING_AUDIT.json");

describe("Question bank taxonomy & mapping integrity", () => {
  const subjects = JSON.parse(fs.readFileSync(SUBJECTS_PATH, "utf8")) as Subject[];
  const topics = JSON.parse(fs.readFileSync(TOPICS_PATH, "utf8")) as Topic[];
  const concepts = JSON.parse(fs.readFileSync(CONCEPTS_PATH, "utf8")) as Concept[];
  const questions = JSON.parse(fs.readFileSync(QUESTIONS_PATH, "utf8")) as PracticeQuestion[];

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const conceptMap = new Map(concepts.map((c) => [c.id, c]));

  it("contains all 227 original questions with zero duplicate question IDs", () => {
    expect(questions).toHaveLength(227);
    const ids = questions.map((q) => q.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(questions.length);
  });

  it("has zero orphaned subjectId, topicId, or conceptId references", () => {
    const orphanedSubjects = questions.filter((q) => !subjectMap.has(q.subjectId)).map((q) => q.id);
    const orphanedTopics = questions.filter((q) => !topicMap.has(q.topicId)).map((q) => `${q.id}:${q.topicId}`);
    const orphanedConcepts = questions.filter((q) => !conceptMap.has(q.conceptId)).map((q) => `${q.id}:${q.conceptId}`);

    expect(orphanedSubjects).toEqual([]);
    expect(orphanedTopics).toEqual([]);
    expect(orphanedConcepts).toEqual([]);
  });

  it("maintains strict taxonomy hierarchy consistency (topic.subjectId === q.subjectId and concept.topicId === q.topicId)", () => {
    const subjectTopicMismatches: string[] = [];
    const topicConceptMismatches: string[] = [];
    const conceptSubjectMismatches: string[] = [];

    for (const q of questions) {
      const topic = topicMap.get(q.topicId);
      const concept = conceptMap.get(q.conceptId);
      if (topic && topic.subjectId !== q.subjectId) {
        subjectTopicMismatches.push(`${q.id}: topic.subjectId=${topic.subjectId} !== q.subjectId=${q.subjectId}`);
      }
      if (concept && concept.topicId !== q.topicId) {
        topicConceptMismatches.push(`${q.id}: concept.topicId=${concept.topicId} !== q.topicId=${q.topicId}`);
      }
      if (concept && concept.subjectId !== q.subjectId) {
        conceptSubjectMismatches.push(`${q.id}: concept.subjectId=${concept.subjectId} !== q.subjectId=${q.subjectId}`);
      }
    }

    expect(subjectTopicMismatches).toEqual([]);
    expect(topicConceptMismatches).toEqual([]);
    expect(conceptSubjectMismatches).toEqual([]);
  });

  it("records all 161 remapped questions in QUESTION_MAPPING_AUDIT.json with valid target IDs", () => {
    expect(fs.existsSync(AUDIT_PATH)).toBe(true);
    const auditRaw = JSON.parse(fs.readFileSync(AUDIT_PATH, "utf8")) as {
      totalRepaired: number;
      repairs: AuditEntry[];
    };

    expect(auditRaw.totalRepaired).toBe(161);
    expect(auditRaw.repairs).toHaveLength(161);

    const auditedIds = new Set(auditRaw.repairs.map((r) => r.questionId));
    expect(auditedIds.size).toBe(161);

    const questionMap = new Map(questions.map((q) => [q.id, q]));

    for (const entry of auditRaw.repairs) {
      expect(entry.questionId).toBeTruthy();
      expect(entry.subjectId).toBeTruthy();
      expect(entry.oldTopicId).toBeTruthy();
      expect(entry.newTopicId).toBeTruthy();
      expect(entry.oldConceptId).toBeTruthy();
      expect(entry.newConceptId).toBeTruthy();
      expect(entry.reason).toBeTruthy();

      expect(topicMap.has(entry.oldTopicId)).toBe(false);
      expect(conceptMap.has(entry.oldConceptId)).toBe(false);
      expect(topicMap.has(entry.newTopicId)).toBe(true);
      expect(conceptMap.has(entry.newConceptId)).toBe(true);

      const q = questionMap.get(entry.questionId);
      expect(q).toBeDefined();
      expect(q!.subjectId).toBe(entry.subjectId);
      expect(q!.topicId).toBe(entry.newTopicId);
      expect(q!.conceptId).toBe(entry.newConceptId);
    }
  });
});
