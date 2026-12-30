import * as fs from "fs";
import * as path from "path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";

const PROJECT_ID = "demo-nurseai-rules-test";
const USER_A = "user_alpha";
const USER_B = "user_beta";

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rulesPath = path.resolve(__dirname, "..", "firestore.rules");
  const rules = fs.readFileSync(rulesPath, "utf8");

  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: "127.0.0.1",
      port: 8080,
    },
  });
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

function dbFor(uid: string | null) {
  return uid
    ? testEnv.authenticatedContext(uid).firestore()
    : testEnv.unauthenticatedContext().firestore();
}

describe("Firestore Rules Emulator Certification (All 9 NurseAI Collections)", () => {
  describe("1. Unauthenticated access (default deny)", () => {
    test("denies unauthenticated read and write across user paths and root", async () => {
      const db = dbFor(null);

      await assertFails(getDoc(doc(db, `users/${USER_A}/mastery/c1`)));
      await assertFails(setDoc(doc(db, `users/${USER_A}/meta/retention`), { streak: 1 }));
      await assertFails(getDoc(doc(db, `users/${USER_A}/attempts/a1`)));
      await assertFails(getDoc(doc(db, `users/${USER_A}/mistakes/c1`)));
      await assertFails(getDoc(doc(db, `users/${USER_A}/quizResults/q1`)));
      await assertFails(getDoc(doc(db, `users/${USER_A}/messages/m1`)));
      await assertFails(getDoc(doc(db, `users/${USER_A}/feedback/f1`)));
      await assertFails(getDoc(doc(db, `users/${USER_A}/topicProgress/t1`)));
      await assertFails(getDoc(doc(db, `users/${USER_A}/mistakeBank/b1`)));
      await assertFails(getDoc(doc(db, "publicData/config")));
    });
  });

  describe("2. Gen 2: users/{uid}/attempts/{attemptId} (create-only, strict payload)", () => {
    const validAttempt = {
      id: "attempt_1",
      userId: USER_A,
      questionId: "q_01",
      conceptId: "c_01",
      topicId: "t_01",
      mode: "MCQ",
      selectedOptionIndex: 1,
      correctOptionIndex: 1,
      isCorrect: true,
      timeSpentSeconds: 12,
      attemptedAt: "2026-12-30T12:00:00.000Z",
    };

    test("allows owner to create valid attempt and read it", async () => {
      const db = dbFor(USER_A);
      await assertSucceeds(setDoc(doc(db, `users/${USER_A}/attempts/attempt_1`), validAttempt));
      await assertSucceeds(getDoc(doc(db, `users/${USER_A}/attempts/attempt_1`)));
    });

    test("denies mismatched userId, missing required fields, and wrong types", async () => {
      const db = dbFor(USER_A);
      await assertFails(
        setDoc(doc(db, `users/${USER_A}/attempts/attempt_forged`), {
          ...validAttempt,
          userId: USER_B,
        })
      );
      await assertFails(
        setDoc(doc(db, `users/${USER_A}/attempts/attempt_no_uid`), {
          id: "attempt_no_uid",
          conceptId: "c_01",
          isCorrect: true,
        })
      );
      await assertFails(
        setDoc(doc(db, `users/${USER_A}/attempts/attempt_bad_type`), {
          ...validAttempt,
          isCorrect: "yes",
        })
      );
    });

    test("denies update and delete by owner (immutable event log)", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), `users/${USER_A}/attempts/attempt_1`), validAttempt);
      });

      const db = dbFor(USER_A);
      await assertFails(
        updateDoc(doc(db, `users/${USER_A}/attempts/attempt_1`), { isCorrect: false })
      );
      await assertFails(deleteDoc(doc(db, `users/${USER_A}/attempts/attempt_1`)));
    });

    test("denies cross-user read and create", async () => {
      const dbB = dbFor(USER_B);
      await assertFails(getDoc(doc(dbB, `users/${USER_A}/attempts/attempt_1`)));
      await assertFails(
        setDoc(doc(dbB, `users/${USER_A}/attempts/attempt_cross`), {
          ...validAttempt,
          userId: USER_B,
        })
      );
    });
  });

  describe("3. Gen 2: users/{uid}/mistakes/{conceptId} & mastery/{conceptId}", () => {
    const validMistake = {
      id: `mistake_${USER_A}_c_01`,
      userId: USER_A,
      conceptId: "c_01",
      topicId: "t_01",
      questionId: "q_01",
      failureCount: 1,
      consecutiveCorrect: 0,
      status: "ACTIVE",
    };

    const validMastery = {
      userId: USER_A,
      conceptId: "c_01",
      topicId: "t_01",
      subjectId: "subj_01",
      state: "IMPROVING",
      totalAttempts: 1,
      correctAttempts: 1,
      consecutiveCorrect: 1,
      easeFactor: 2.5,
      intervalDays: 1,
    };

    test("allows owner create, valid update, and collection list", async () => {
      const db = dbFor(USER_A);
      await assertSucceeds(setDoc(doc(db, `users/${USER_A}/mistakes/c_01`), validMistake));
      await assertSucceeds(
        updateDoc(doc(db, `users/${USER_A}/mistakes/c_01`), {
          consecutiveCorrect: 1,
          status: "IMPROVING",
        })
      );
      await assertSucceeds(getDocs(collection(db, `users/${USER_A}/mistakes`)));

      await assertSucceeds(setDoc(doc(db, `users/${USER_A}/mastery/c_01`), validMastery));
      await assertSucceeds(
        updateDoc(doc(db, `users/${USER_A}/mastery/c_01`), {
          state: "MASTERED",
          consecutiveCorrect: 3,
        })
      );
      await assertSucceeds(getDocs(collection(db, `users/${USER_A}/mastery`)));
    });

    test("denies mismatched userId/conceptId on create and mutation on update", async () => {
      const db = dbFor(USER_A);
      await assertFails(
        setDoc(doc(db, `users/${USER_A}/mistakes/c_01`), { ...validMistake, userId: USER_B })
      );
      await assertFails(
        setDoc(doc(db, `users/${USER_A}/mistakes/c_01`), { ...validMistake, conceptId: "c_other" })
      );
      await assertFails(
        setDoc(doc(db, `users/${USER_A}/mastery/c_01`), { ...validMastery, userId: USER_B })
      );
      await assertFails(
        setDoc(doc(db, `users/${USER_A}/mastery/c_01`), { ...validMastery, conceptId: "c_other" })
      );

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), `users/${USER_A}/mistakes/c_01`), validMistake);
        await setDoc(doc(ctx.firestore(), `users/${USER_A}/mastery/c_01`), validMastery);
      });

      await assertFails(
        updateDoc(doc(db, `users/${USER_A}/mistakes/c_01`), { userId: USER_B })
      );
      await assertFails(
        updateDoc(doc(db, `users/${USER_A}/mistakes/c_01`), { conceptId: "c_tampered" })
      );
      await assertFails(
        updateDoc(doc(db, `users/${USER_A}/mastery/c_01`), { userId: USER_B })
      );
      await assertFails(
        updateDoc(doc(db, `users/${USER_A}/mastery/c_01`), { conceptId: "c_tampered" })
      );
    });

    test("denies owner delete and cross-user access", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), `users/${USER_A}/mistakes/c_01`), validMistake);
        await setDoc(doc(ctx.firestore(), `users/${USER_A}/mastery/c_01`), validMastery);
      });

      const dbA = dbFor(USER_A);
      await assertFails(deleteDoc(doc(dbA, `users/${USER_A}/mistakes/c_01`)));
      await assertFails(deleteDoc(doc(dbA, `users/${USER_A}/mastery/c_01`)));

      const dbB = dbFor(USER_B);
      await assertFails(getDoc(doc(dbB, `users/${USER_A}/mistakes/c_01`)));
      await assertFails(getDoc(doc(dbB, `users/${USER_A}/mastery/c_01`)));
      await assertFails(getDocs(collection(dbB, `users/${USER_A}/mastery`)));
    });
  });

  describe("4. Shared mutable doc: users/{uid}/meta/retention", () => {
    test("allows owner create/read/full replace without userId; denies delete and cross-user", async () => {
      const dbA = dbFor(USER_A);
      const ref = doc(dbA, `users/${USER_A}/meta/retention`);
      await assertSucceeds(
        setDoc(ref, {
          dailyGoal: 10,
          todayProgress: 5,
          lastActiveDate: "2026-12-30",
          streak: 1,
          completedToday: { t1: true },
        })
      );
      await assertSucceeds(getDoc(ref));
      await assertSucceeds(
        setDoc(ref, {
          dailyGoal: 10,
          todayProgress: 10,
          lastActiveDate: "2026-12-31",
          streak: 2,
          completedToday: { t2: true },
        })
      );
      await assertFails(deleteDoc(ref));

      const dbB = dbFor(USER_B);
      await assertFails(getDoc(doc(dbB, `users/${USER_A}/meta/retention`)));
      await assertFails(setDoc(doc(dbB, `users/${USER_A}/meta/retention`), { streak: 99 }));
    });
  });

  describe("5. Gen 1 append-only logs: quizResults, messages, feedback", () => {
    test("allows owner create and app query patterns; denies update, delete, and cross-user", async () => {
      const dbA = dbFor(USER_A);

      // quizResults
      const qRef = await assertSucceeds(
        addDoc(collection(dbA, `users/${USER_A}/quizResults`), {
          topic: "Pneumonia",
          score: 4,
          total: 5,
          createdAt: "2026-12-30T12:00:00.000Z",
        })
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(dbA, `users/${USER_A}/quizResults`),
            orderBy("createdAt", "desc"),
            limit(50)
          )
        )
      );
      await assertFails(updateDoc(qRef, { score: 5 }));
      await assertFails(deleteDoc(qRef));

      // messages
      const mRef = await assertSucceeds(
        addDoc(collection(dbA, `users/${USER_A}/messages`), {
          role: "assistant",
          content: "Verified summary",
          createdAt: "2026-12-30T12:00:00.000Z",
        })
      );
      await assertSucceeds(
        getDocs(
          query(collection(dbA, `users/${USER_A}/messages`), orderBy("createdAt", "asc"))
        )
      );
      await assertFails(updateDoc(mRef, { content: "tampered" }));
      await assertFails(deleteDoc(mRef));

      // feedback
      const fRef = await assertSucceeds(
        addDoc(collection(dbA, `users/${USER_A}/feedback`), {
          messageId: mRef.id,
          type: "helpful",
          createdAt: "2026-12-30T12:01:00.000Z",
        })
      );
      await assertSucceeds(getDoc(fRef));
      await assertFails(updateDoc(fRef, { type: "not_helpful" }));
      await assertFails(deleteDoc(fRef));

      // cross-user denials
      const dbB = dbFor(USER_B);
      await assertFails(getDocs(collection(dbB, `users/${USER_A}/quizResults`)));
      await assertFails(getDocs(collection(dbB, `users/${USER_A}/messages`)));
      await assertFails(getDoc(doc(dbB, `users/${USER_A}/feedback/${fRef.id}`)));
    });
  });

  describe("6. Gen 1 mutable docs: topicProgress, mistakeBank", () => {
    test("allows owner create, merge update, and mistakeBank query; denies delete and cross-user", async () => {
      const dbA = dbFor(USER_A);

      // topicProgress
      const tpRef = doc(dbA, `users/${USER_A}/topicProgress/t_01`);
      await assertSucceeds(setDoc(tpRef, { status: "attempted" }, { merge: true }));
      await assertSucceeds(
        setDoc(tpRef, { status: "completed", lastScore: 4, attempts: 1 }, { merge: true })
      );
      await assertFails(deleteDoc(tpRef));

      // mistakeBank
      const mbRef = doc(dbA, `users/${USER_A}/mistakeBank/mb_01`);
      await assertSucceeds(
        setDoc(mbRef, {
          topic: "Pneumonia",
          question: "Sample question?",
          mastered: false,
          mistakeCount: 1,
        })
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(dbA, `users/${USER_A}/mistakeBank`),
            where("mastered", "==", false),
            limit(15)
          )
        )
      );
      await assertSucceeds(setDoc(mbRef, { mastered: true }, { merge: true }));
      await assertFails(deleteDoc(mbRef));

      // cross-user denials
      const dbB = dbFor(USER_B);
      await assertFails(getDoc(doc(dbB, `users/${USER_A}/topicProgress/t_01`)));
      await assertFails(
        getDocs(
          query(
            collection(dbB, `users/${USER_A}/mistakeBank`),
            where("mastered", "==", false),
            limit(15)
          )
        )
      );
    });
  });

  describe("7. Unknown subcollections and top-level paths (default deny)", () => {
    test("denies owner read/write to unknown subcollections and top-level paths", async () => {
      const dbA = dbFor(USER_A);
      await assertFails(getDoc(doc(dbA, `users/${USER_A}/unknownSub/doc1`)));
      await assertFails(setDoc(doc(dbA, `users/${USER_A}/unknownSub/doc1`), { x: 1 }));
      await assertFails(getDoc(doc(dbA, "admin/settings")));
      await assertFails(setDoc(doc(dbA, "publicData/item"), { y: 2 }));
    });
  });
});
