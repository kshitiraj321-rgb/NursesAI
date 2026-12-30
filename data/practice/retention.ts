/**
 * NurseAI — Shared Retention & Streak Helper
 *
 * Single authoritative pure calculation for `users/{uid}/meta/retention`.
 * Deterministic when an explicit ISO date string (`YYYY-MM-DD`) is passed.
 */

export const DEFAULT_DAILY_GOAL = 10;

export interface RetentionState {
  dailyGoal: number;
  todayProgress: number;
  lastActiveDate: string;
  streak: number;
  completedToday: Record<string, boolean>;
}

export interface UpdateRetentionOptions {
  /** Unique activity key for same-day deduplication (e.g., safeTopicId or sessionId) */
  activityId: string;
  /** Number of questions/units completed in this activity */
  progressDelta: number;
  /** Explicit ISO date string (`YYYY-MM-DD`); defaults to current UTC date */
  todayString?: string;
  /** Fallback daily goal when existing document omits or invalidates `dailyGoal` */
  defaultDailyGoal?: number;
}

export interface RetentionUpdateResult {
  next: RetentionState;
  streakIncremented: boolean;
  progressAdded: number;
  alreadyCompleted: boolean;
  streakReset: boolean;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns a UTC `YYYY-MM-DD` date string. */
export function getTodayDateString(now: Date = new Date()): string {
  return now.toISOString().split("T")[0];
}

function parseUtcDateMs(dateStr: string): number {
  const match = ISO_DATE_RE.exec(dateStr.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    return Date.UTC(year, month, day);
  }
  return Date.parse(dateStr);
}

/**
 * Computes the whole-day difference (`toDateStr - fromDateStr`) using UTC dates
 * to avoid DST off-by-one errors. Returns `0` if either input cannot be parsed.
 */
export function getCalendarDayDiff(fromDateStr: string, toDateStr: string): number {
  const fromMs = parseUtcDateMs(fromDateStr);
  const toMs = parseUtcDateMs(toDateStr);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
    return 0;
  }
  return Math.floor((toMs - fromMs) / (1000 * 3600 * 24));
}

/** Normalizes a partial or missing Firestore retention document into a valid state. */
export function normalizeRetentionState(
  raw: Partial<RetentionState> | null | undefined,
  todayString: string = getTodayDateString(),
  defaultDailyGoal: number = DEFAULT_DAILY_GOAL
): RetentionState {
  const safeDefaultGoal =
    Number.isFinite(defaultDailyGoal) && defaultDailyGoal > 0
      ? Math.floor(defaultDailyGoal)
      : DEFAULT_DAILY_GOAL;

  const dailyGoal =
    typeof raw?.dailyGoal === "number" && Number.isFinite(raw.dailyGoal) && raw.dailyGoal > 0
      ? Math.floor(raw.dailyGoal)
      : safeDefaultGoal;

  const todayProgress =
    typeof raw?.todayProgress === "number" && Number.isFinite(raw.todayProgress) && raw.todayProgress >= 0
      ? raw.todayProgress
      : 0;

  const streak =
    typeof raw?.streak === "number" && Number.isFinite(raw.streak) && raw.streak >= 0
      ? Math.floor(raw.streak)
      : 0;

  const lastActiveDate =
    typeof raw?.lastActiveDate === "string" && raw.lastActiveDate.trim().length > 0
      ? raw.lastActiveDate.trim()
      : todayString;

  const completedToday: Record<string, boolean> = {};
  if (raw?.completedToday && typeof raw.completedToday === "object") {
    for (const [key, value] of Object.entries(raw.completedToday)) {
      if (value) {
        completedToday[key] = true;
      }
    }
  }

  return {
    dailyGoal,
    todayProgress,
    lastActiveDate,
    streak,
    completedToday,
  };
}

/**
 * Pure deterministic transition for `users/{uid}/meta/retention`.
 *
 * Rules:
 * - On a new day (`lastActiveDate !== todayString`), resets `todayProgress` and `completedToday`.
 * - If more than 1 calendar day has elapsed since `lastActiveDate`, resets `streak` to `0`.
 * - Deduplicates progress per `activityId` within the same calendar day.
 * - Increments `streak` by `1` when `todayProgress` crosses from `< dailyGoal` to `>= dailyGoal`.
 */
export function updateRetention(
  existing: Partial<RetentionState> | null | undefined,
  options: UpdateRetentionOptions
): RetentionUpdateResult {
  const todayString = options.todayString ?? getTodayDateString();
  const state = normalizeRetentionState(existing, todayString, options.defaultDailyGoal);
  const delta =
    typeof options.progressDelta === "number" &&
    Number.isFinite(options.progressDelta) &&
    options.progressDelta > 0
      ? options.progressDelta
      : 0;

  let streakReset = false;

  if (state.lastActiveDate !== todayString) {
    const diffDays = getCalendarDayDiff(state.lastActiveDate, todayString);
    if (diffDays > 1) {
      state.streak = 0;
      streakReset = true;
    }
    state.todayProgress = 0;
    state.completedToday = {};
    state.lastActiveDate = todayString;
  }

  if (state.completedToday[options.activityId]) {
    return {
      next: state,
      streakIncremented: false,
      progressAdded: 0,
      alreadyCompleted: true,
      streakReset,
    };
  }

  const previousProgress = state.todayProgress;
  state.todayProgress += delta;
  state.completedToday[options.activityId] = true;

  let streakIncremented = false;
  if (previousProgress < state.dailyGoal && state.todayProgress >= state.dailyGoal) {
    state.streak += 1;
    streakIncremented = true;
  }

  return {
    next: state,
    streakIncremented,
    progressAdded: delta,
    alreadyCompleted: false,
    streakReset,
  };
}

