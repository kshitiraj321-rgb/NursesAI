/* global __dirname */
/**
 * Generates a read-only clinical content review queue summary from the bundled
 * Knowledge Backbone and Practice Question JSON files.
 *
 * NEVER modifies content or promotes verificationStatus.
 * Only qualified human reviewers may approve HUMAN_VERIFIED / PUBLISHED status.
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const readJson = (relPath) =>
  JSON.parse(fs.readFileSync(path.join(root, relPath), "utf8"));

const topics = readJson("data/knowledge/topics.json");
const concepts = readJson("data/knowledge/concepts.json");
const questions = readJson("data/practice/questions.json");

const needsReview = (items) =>
  items.filter(
    (item) =>
      !item.meta ||
      item.meta.verificationStatus === "REVIEW_REQUIRED" ||
      item.meta.verificationStatus === "AI_GENERATED" ||
      !item.meta.reviewedBy
  );

const topicQueue = needsReview(topics);
const conceptQueue = needsReview(concepts);
const questionQueue = needsReview(questions);

const summary = {
  generatedAt: new Date().toISOString(),
  topicsTotal: topics.length,
  topicsNeedingHumanReview: topicQueue.length,
  conceptsTotal: concepts.length,
  conceptsNeedingHumanReview: conceptQueue.length,
  questionsTotal: questions.length,
  questionsNeedingHumanReview: questionQueue.length,
  practiceModes: questions.reduce((acc, q) => {
    acc[q.mode] = (acc[q.mode] || 0) + 1;
    return acc;
  }, {}),
};

console.log(JSON.stringify(summary, null, 2));
