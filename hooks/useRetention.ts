import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../firebase";
import { DEFAULT_DAILY_GOAL, normalizeRetentionState } from "../data/practice/retention";

export interface RetentionData {
  dailyGoal: number;
  todayProgress: number;
  lastActiveDate: string;
  streak: number;
  error?: Error | null;
}

const DEFAULT_RETENTION_DATA: RetentionData = {
  dailyGoal: DEFAULT_DAILY_GOAL,
  todayProgress: 0,
  lastActiveDate: "",
  streak: 0,
  error: null,
};

export function useRetention(userUid?: string): RetentionData {
  const uid = userUid || auth.currentUser?.uid;
  const [state, setState] = useState<{ uid: string; data: RetentionData } | null>(null);

  useEffect(() => {
    if (!uid) {
      return;
    }

    const unsubscribe = onSnapshot(
      doc(db, "users", uid, "meta", "retention"),
      (docSnap) => {
        if (docSnap.exists()) {
          const normalized = normalizeRetentionState(
            docSnap.data() as Partial<RetentionData>,
            ""
          );
          setState({
            uid,
            data: {
              dailyGoal: normalized.dailyGoal,
              todayProgress: normalized.todayProgress,
              lastActiveDate: normalized.lastActiveDate,
              streak: normalized.streak,
              error: null,
            },
          });
        } else {
          setState({ uid, data: DEFAULT_RETENTION_DATA });
        }
      },
      (err) => {
        const error = err instanceof Error ? err : new Error(String(err));
        setState((prev) => ({
          uid,
          data: {
            ...(prev && prev.uid === uid ? prev.data : DEFAULT_RETENTION_DATA),
            error,
          },
        }));
      }
    );

    return () => unsubscribe();
  }, [uid]);

  if (!uid || !state || state.uid !== uid) {
    return DEFAULT_RETENTION_DATA;
  }

  return state.data;
}
