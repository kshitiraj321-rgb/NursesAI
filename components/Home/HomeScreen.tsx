import React, { useState, useEffect, useMemo, useCallback, useSyncExternalStore } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Dimensions,
  Platform,
  Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { doc, getDoc } from "firebase/firestore";

import { useAuth } from "../../context/AuthContext";
import { useIntelligenceContext, IntelligenceData } from "../../context/IntelligenceContext";
import { practiceRepository } from "../../data/practice/repository";
import { getCalendarDayDiff, getTodayDateString } from "../../data/practice/retention";
import { knowledgeRepository } from "../../data/knowledge/repository";
import { db } from "../../firebase";
import { stitchTheme } from "../../constants/stitchTheme";

const { colors, typography, radii, spacing } = stitchTheme;
const { width: SCREEN_WIDTH } = Dimensions.get("window");

const getDefaultFocusContent = () => {
  const subjects = knowledgeRepository.getAllSubjects();
  for (const subject of subjects) {
    const topics = knowledgeRepository.getTopicsForSubject(subject.id);
    if (topics.length > 0) {
      const topic = topics[0];
      const concepts = knowledgeRepository.getConceptsForTopic(topic.id);
      return { subject, topic, concept: concepts[0] };
    }
  }
  return null;
};

const DEFAULT_FOCUS_CONTENT = getDefaultFocusContent();

export interface HomeScreenProps {
  user?: any;
  onNavigateTab?: (tab: string) => void;
  // Test isolation overrides (only active when explicitly injected in test harness)
  testOverrides?: {
    intelligenceData?: Partial<IntelligenceData>;
    intelligenceLoading?: boolean;
    intelligenceError?: string | null;
    masteryMetrics?: {
      mastered: number;
      improving: number;
      totalAttempts: number;
      accuracy: number;
    };
    streak?: number | null;
    mistakeCount?: number | null;
    isOffline?: boolean;
  };
}

export default function HomeScreen({ user: propUser, onNavigateTab, testOverrides }: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // ─── 1. AUTHENTICATED USER IDENTITY ─────────────────────────────────────
  const { user: authUser } = useAuth();
  const effectiveUser = propUser !== undefined ? propUser : authUser;

  const displayName = useMemo(() => {
    if (effectiveUser?.displayName && typeof effectiveUser.displayName === "string") {
      const trimmed = effectiveUser.displayName.trim();
      if (trimmed.length > 0) {
        return trimmed.split(" ")[0];
      }
    }
    if (effectiveUser?.email && typeof effectiveUser.email === "string") {
      const emailPrefix = effectiveUser.email.split("@")[0]?.trim();
      if (emailPrefix) {
        return emailPrefix;
      }
    }
    return "Nurse";
  }, [effectiveUser]);

  // ─── 2. REAL INTELLIGENCE CONTEXT BINDINGS ──────────────────────────────
  const {
    data: realIntelligenceData,
    loading: realIntelligenceLoading,
    error: realIntelligenceError,
    refresh: refreshIntelligence,
  } = useIntelligenceContext();

  const intelligenceData = testOverrides?.intelligenceData
    ? { ...realIntelligenceData, ...testOverrides.intelligenceData }
    : realIntelligenceData;

  const intelligenceLoading = testOverrides?.intelligenceLoading !== undefined
    ? testOverrides.intelligenceLoading
    : realIntelligenceLoading;

  const intelligenceError = testOverrides?.intelligenceError !== undefined
    ? testOverrides.intelligenceError
    : realIntelligenceError;

  // ─── 3. AUTHORITATIVE STUDY STREAK (Firestore meta/retention) ───────────
  const [dbStreak, setDbStreak] = useState<number | null>(null);
  const [streakError, setStreakError] = useState(false);

  useEffect(() => {
    if (!effectiveUser?.uid || testOverrides?.streak !== undefined) return;

    let isMounted = true;
    const fetchStreak = async () => {
      try {
        const metaRef = doc(db, "users", effectiveUser.uid, "meta", "retention");
        const snap = await getDoc(metaRef);
        if (isMounted) {
          setStreakError(false);
          if (snap.exists()) {
            const data = snap.data();
            const todayString = getTodayDateString();
            const lastActive = String(data.lastActiveDate || todayString);
            const diffDays = getCalendarDayDiff(lastActive, todayString);
            // Invalidate streak if inactive for more than 1 day
            const activeStreak = diffDays > 1 ? 0 : Number(data.streak || 0);
            setDbStreak(activeStreak);
          } else {
            setDbStreak(0);
          }
        }
      } catch {
        if (isMounted) {
          setDbStreak(null);
          setStreakError(true);
        }
      }
    };

    fetchStreak();
    return () => {
      isMounted = false;
    };
  }, [effectiveUser?.uid, testOverrides?.streak]);

  const streak = testOverrides?.streak !== undefined
    ? testOverrides.streak
    : effectiveUser?.uid
    ? dbStreak
    : 0;

  // ─── 4. CANONICAL GEN 2 MISTAKE BANK STATE (Reactive cache subscription) ───
  useSyncExternalStore(
    practiceRepository.subscribe,
    practiceRepository.getCacheVersion,
    practiceRepository.getCacheVersion
  );

  const mistakeHydration = effectiveUser?.uid
    ? practiceRepository.getHydrationState(effectiveUser.uid)
    : null;
  const mistakeLoading = Boolean(
    effectiveUser?.uid &&
    testOverrides?.mistakeCount === undefined &&
    mistakeHydration?.status === "LOADING"
  );
  const mistakeError = Boolean(
    effectiveUser?.uid &&
    testOverrides?.mistakeCount === undefined &&
    mistakeHydration?.status === "ERROR"
  );

  const mistakeCount = testOverrides?.mistakeCount !== undefined
    ? testOverrides.mistakeCount
    : effectiveUser?.uid
    ? practiceRepository.getActiveMistakes(effectiveUser.uid).length
    : 0;

  // ─── 5. AUTHORITATIVE CONCEPT MASTERY METRICS ────────────────────────────
  const masteryMetrics = testOverrides?.masteryMetrics
    ? testOverrides.masteryMetrics
    : effectiveUser?.uid
    ? practiceRepository.getGlobalMasteryMetrics(effectiveUser.uid)
    : {
        mastered: 0,
        improving: 0,
        totalAttempts: 0,
        accuracy: 0,
      };

  // ─── 6. DYNAMIC HERO TOPIC & PROGRESS RESOLUTION ──────────────────────────
  const recommendedTopic = intelligenceData.recommendedTopic || intelligenceData.weakestTopic || null;
  const activeTopicStat = recommendedTopic && intelligenceData.topicStats ? intelligenceData.topicStats[recommendedTopic] : null;

  // Derive top 2 attempted subject breakdown strips from topicStats
  const subjectBreakdown = useMemo(() => {
    if (!intelligenceData.topicStats) return [];
    return Object.entries(intelligenceData.topicStats)
      .map(([topicName, stat]) => ({
        name: topicName,
        accuracy: Math.min(100, Math.max(0, stat.accuracy || 0)),
        attempts: stat.attempts || 0,
      }))
      .sort((a, b) => b.attempts - a.attempts)
      .slice(0, 2);
  }, [intelligenceData.topicStats]);

  // ─── 7. DYNAMIC FOCUS CONCEPT (From knowledgeRepository) ────────────────
  const focusContent = DEFAULT_FOCUS_CONTENT;

  // ─── 8. INTERACTIVE ACTION ROUTING ────────────────────────────────────────
  const handleResumeLearning = useCallback(() => {
    if (recommendedTopic) {
      router.push({
        pathname: "/quiz" as any,
        params: { type: "pyq", topic: recommendedTopic },
      });
    } else {
      router.push("/(tabs)/learn" as any);
    }
  }, [recommendedTopic, router]);

  const handleReviewMistakes = useCallback(() => {
    router.push("/mistake-bank" as any);
  }, [router]);

  const handleHubNavigation = useCallback((route: string) => {
    switch (route) {
      case "pyq":
        if (recommendedTopic) {
          router.push({ pathname: "/quiz" as any, params: { type: "pyq", topic: recommendedTopic } });
        } else {
          router.push("/(tabs)/practice" as any);
        }
        break;
      case "drill":
        router.push({ pathname: "/practice-session" as any, params: { mode: "CONCEPT_CHECK" } });
        break;
      case "calc":
        router.push("/toolbox/drops-per-min" as any);
        break;
      case "askai":
        router.push("/(tabs)/askai" as any);
        break;
      default:
        break;
    }
  }, [recommendedTopic, router]);

  const handleTestFocusConcept = useCallback(() => {
    if (DEFAULT_FOCUS_CONTENT?.concept) {
      router.push({
        pathname: "/practice-session" as any,
        params: { conceptId: DEFAULT_FOCUS_CONTENT.concept.id },
      });
      return;
    }
    if (DEFAULT_FOCUS_CONTENT?.topic) {
      router.push({
        pathname: "/practice-session" as any,
        params: { topicId: DEFAULT_FOCUS_CONTENT.topic.id },
      });
      return;
    }
    router.push({
      pathname: "/practice-session" as any,
      params: { mode: "CONCEPT_CHECK" },
    });
  }, [router]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.surfaceContainer} />

      {/* ─── STICKY HEADER ─────────────────────────────────────────────────── */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.headerInner}>
          {/* Brand Mark & Title */}
          <View style={styles.brandRow}>
            <View style={styles.logoMarkContainer}>
              <MaterialIcons name="local-hospital" size={18} color={colors.primary} />
            </View>
            <View style={styles.brandTitles}>
              <Text style={styles.brandTitle}>NurseAI</Text>
              <Text style={styles.brandDot}>•</Text>
              <Text style={styles.brandSubtitle}>Home</Text>
            </View>
          </View>

          {/* Right: Target Badge & User Avatar */}
          <View style={styles.headerRight}>
            <View style={styles.targetPill}>
              <MaterialIcons name="verified" size={14} color={colors.secondary} style={{ marginRight: 4 }} />
              <Text style={styles.targetPillText}>NORCET / BSc</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push("/profile" as any)}
              style={styles.avatarButton}
              accessibilityRole="button"
              accessibilityLabel="Open User Profile"
            >
              <View style={styles.avatarRing}>
                <Image
                  source={require("../../assets/images/nurse-avatar.png")}
                  style={styles.avatarImage}
                />
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* ─── MAIN SCROLLABLE CONTENT ────────────────────────────────────────── */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 72 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── 1. TOP GREETING & REAL TARGET META ───────────────────────────── */}
        <View style={styles.greetingSection}>
          <View style={styles.greetingTextContainer}>
            <View style={styles.greetingTitleRow}>
              <Text style={styles.greetingTitle}>Namaste, {displayName}</Text>
              <Text style={styles.greetingEmoji}>🙏</Text>
            </View>

            <View style={styles.greetingMetaRow}>
              <Text style={styles.targetLabel}>NORCET 2026 TARGET</Text>
              <View style={styles.metaDot} />
              {streak !== null && streak > 0 ? (
                <View style={styles.streakBadge}>
                  <Text style={styles.streakText}>Day {streak} Streak</Text>
                  <MaterialIcons name="local-fire-department" size={14} color={colors.warning} />
                </View>
              ) : streakError ? (
                <View style={[styles.streakBadge, { backgroundColor: "rgba(251, 191, 36, 0.08)" }]}>
                  <Text style={styles.streakText}>Streak unavailable</Text>
                  <MaterialIcons name="cloud-off" size={13} color={colors.warning} />
                </View>
              ) : (
                <View style={[styles.streakBadge, { backgroundColor: "rgba(251, 191, 36, 0.08)" }]}>
                  <Text style={styles.streakText}>Day 1 • Start Streak</Text>
                  <MaterialIcons name="local-fire-department" size={14} color={colors.warning} />
                </View>
              )}
            </View>
          </View>

          <TouchableOpacity
            style={styles.calendarButton}
            activeOpacity={0.8}
            onPress={() => router.push("/dailytopics" as any)}
            accessibilityRole="button"
            accessibilityLabel="Open Daily Topics"
          >
            <MaterialIcons name="calendar-today" size={22} color={colors.onSurface} />
          </TouchableOpacity>
        </View>

        {/* ─── INTELLIGENCE SYNC WARNING BANNER ─────────────────────────────── */}
        {intelligenceError && (
          <View style={styles.syncWarningBanner} accessibilityRole="alert">
            <MaterialIcons name="warning-amber" size={16} color={colors.warning} />
            <Text style={styles.syncWarningText} numberOfLines={2}>
              Could not refresh analytics right now. Showing last available data.
            </Text>
            <TouchableOpacity
              onPress={() => void refreshIntelligence()}
              style={styles.syncRetryButton}
              accessibilityRole="button"
              accessibilityLabel="Retry refreshing analytics"
            >
              <Text style={styles.syncRetryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ─── 2. PRIMARY NEXT ACTION CARD (INTELLIGENCE-DRIVEN) ────────────── */}
        <View style={styles.heroCard}>
          {/* Ambient Mint Glow Background Circle */}
          <View style={styles.heroAmbientGlow} />

          <View style={styles.heroTopRow}>
            <View style={styles.continueLearningBadge}>
              <MaterialIcons name="bolt" size={14} color={colors.primary} style={{ marginRight: 2 }} />
              <Text style={styles.continueLearningText}>
                {recommendedTopic ? "RECOMMENDED FOCUS" : "GETTING STARTED"}
              </Text>
            </View>
            <View style={styles.topicStepBadge}>
              <Text style={styles.topicStepText}>
                {activeTopicStat
                  ? `${activeTopicStat.attempts} Attempt${activeTopicStat.attempts === 1 ? "" : "s"}`
                  : "First Step"}
              </Text>
            </View>
          </View>

          <View style={styles.heroTitles}>
            <Text style={styles.heroSubject}>
              {recommendedTopic ? "Clinical Nursing Practice" : "Clinical Foundations"}
            </Text>
            <Text style={styles.heroHeadline}>
              {recommendedTopic || "Core Nursing Foundations & Safety"}
            </Text>
          </View>

          {/* Module Progress Bar */}
          <View style={styles.progressContainer}>
            <View style={styles.progressLabelRow}>
              <Text style={styles.progressLabel}>
                {activeTopicStat ? "Topic Accuracy" : "Assessment Status"}
              </Text>
              <Text style={styles.progressValue}>
                {activeTopicStat ? `${activeTopicStat.accuracy}%` : "Ready to Start"}
              </Text>
            </View>
            <View style={styles.progressBarTrack}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: activeTopicStat ? `${Math.min(100, Math.max(8, activeTopicStat.accuracy))}%` : "0%" },
                ]}
              />
            </View>
          </View>

          {/* Primary Action Button */}
          <TouchableOpacity
            style={styles.primaryActionButton}
            activeOpacity={0.9}
            onPress={handleResumeLearning}
            accessibilityRole="button"
            accessibilityLabel={recommendedTopic ? "Resume Practice" : "Start Learning"}
          >
            <MaterialIcons name="play-arrow" size={20} color={colors.onPrimaryContainer} />
            <Text style={styles.primaryActionButtonText}>
              {recommendedTopic ? "Resume Practice Quiz" : "Start Learning (5 min)"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* ─── 3. CLINICAL SAFEGUARD MISTAKE QUEUE (ISOLATED & ACCURATE) ─────── */}
        {mistakeCount !== null && mistakeCount > 0 ? (
          <View style={styles.mistakeCard}>
            <View style={styles.mistakeTopRow}>
              <View style={styles.mistakeIconBadge}>
                <MaterialIcons name="sync-problem" size={20} color={colors.error} />
              </View>

              <View style={styles.mistakeTextWrapper}>
                <View style={styles.mistakeHeaderLine}>
                  <Text style={styles.mistakeTitle}>
                    {mistakeCount} Mistake{mistakeCount === 1 ? "" : "s"} Due for Review
                  </Text>
                  <View style={styles.mistakePill}>
                    <Text style={styles.mistakePillText}>Active Retention</Text>
                  </View>
                </View>
                <Text style={styles.mistakeSubtitle} numberOfLines={1}>
                  Requires 2 consecutive correct attempts to resolve
                </Text>
              </View>
            </View>

            {/* Inset Memory Decay Strip */}
            <View style={styles.mistakeBottomBar}>
              <View style={styles.mistakeDecayInfo}>
                <MaterialIcons name="alarm" size={15} color={colors.tertiary} />
                <Text style={styles.mistakeDecayText}>Memory Decay Interval: 24h</Text>
              </View>

              <TouchableOpacity
                style={styles.mistakeReviewButton}
                activeOpacity={0.8}
                onPress={handleReviewMistakes}
                accessibilityRole="button"
                accessibilityLabel="Review active mistakes"
              >
                <Text style={styles.mistakeReviewButtonText}>Review ({Math.min(mistakeCount * 2, 10)} min)</Text>
                <MaterialIcons name="chevron-right" size={16} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
        ) : mistakeLoading ? (
          <View style={[styles.mistakeCard, { opacity: 0.7 }]}>
            <View style={styles.mistakeTopRow}>
              <View style={[styles.mistakeIconBadge, { backgroundColor: "rgba(78, 222, 163, 0.15)" }]}>
                <MaterialIcons name="hourglass-empty" size={20} color={colors.primary} />
              </View>
              <View style={styles.mistakeTextWrapper}>
                <Text style={styles.mistakeTitle}>Checking Clinical Safeguards...</Text>
                <Text style={styles.mistakeSubtitle}>Synchronizing mistake bank records</Text>
              </View>
            </View>
          </View>
        ) : mistakeError ? (
          <View style={[styles.mistakeCard, { borderColor: "rgba(251, 191, 36, 0.35)" }]} accessibilityRole="alert">
            <View style={styles.mistakeTopRow}>
              <View style={[styles.mistakeIconBadge, { backgroundColor: "rgba(251, 191, 36, 0.14)" }]}>
                <MaterialIcons name="warning-amber" size={20} color={colors.warning} />
              </View>

              <View style={styles.mistakeTextWrapper}>
                <View style={styles.mistakeHeaderLine}>
                  <Text style={styles.mistakeTitle}>Could not verify mistakes</Text>
                  <View style={[styles.mistakePill, { backgroundColor: "rgba(251, 191, 36, 0.18)" }]}>
                    <Text style={[styles.mistakePillText, { color: colors.warning }]}>Sync Issue</Text>
                  </View>
                </View>
                <Text style={styles.mistakeSubtitle} numberOfLines={2}>
                  Unable to sync mistake bank right now. Retry before assuming all clear.
                </Text>
              </View>
            </View>

            <View style={styles.mistakeBottomBar}>
              <View style={styles.mistakeDecayInfo}>
                <MaterialIcons name="cloud-off" size={15} color={colors.warning} />
                <Text style={styles.mistakeDecayText}>Clinical Safeguard: Unverified</Text>
              </View>

              <TouchableOpacity
                style={styles.mistakeReviewButton}
                activeOpacity={0.8}
                onPress={handleReviewMistakes}
                accessibilityRole="button"
                accessibilityLabel="Open mistake bank to retry sync"
              >
                <Text style={styles.mistakeReviewButtonText}>Retry</Text>
                <MaterialIcons name="chevron-right" size={16} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={[styles.mistakeCard, { borderColor: "rgba(78, 222, 163, 0.25)" }]}>
            <View style={styles.mistakeTopRow}>
              <View style={[styles.mistakeIconBadge, { backgroundColor: "rgba(78, 222, 163, 0.15)" }]}>
                <MaterialIcons name="check-circle" size={20} color={colors.primary} />
              </View>

              <View style={styles.mistakeTextWrapper}>
                <View style={styles.mistakeHeaderLine}>
                  <Text style={styles.mistakeTitle}>All Clinical Mistakes Resolved</Text>
                  <View style={[styles.mistakePill, { backgroundColor: "rgba(78, 222, 163, 0.2)" }]}>
                    <Text style={[styles.mistakePillText, { color: colors.primary }]}>Mastered</Text>
                  </View>
                </View>
                <Text style={styles.mistakeSubtitle} numberOfLines={1}>
                  No clinical errors pending review
                </Text>
              </View>
            </View>

            <View style={styles.mistakeBottomBar}>
              <View style={styles.mistakeDecayInfo}>
                <MaterialIcons name="verified-user" size={15} color={colors.primary} />
                <Text style={styles.mistakeDecayText}>Clinical Safeguard: Active</Text>
              </View>

              <TouchableOpacity
                style={styles.mistakeReviewButton}
                activeOpacity={0.8}
                onPress={handleReviewMistakes}
                accessibilityRole="button"
                accessibilityLabel="View mistake bank history"
              >
                <Text style={styles.mistakeReviewButtonText}>View History</Text>
                <MaterialIcons name="chevron-right" size={16} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ─── 4. QUICK ACCESS HUB (RAPID CLINICAL HUB) ─────────────────────── */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Rapid Clinical Hub</Text>
            <Text style={styles.sectionSubtitleTag}>1-Tap Launch</Text>
          </View>

          <View style={styles.hubGrid}>
            {/* Card 1: PYQ Practice */}
            <TouchableOpacity
              style={styles.hubCard}
              activeOpacity={0.8}
              onPress={() => handleHubNavigation("pyq")}
              accessibilityRole="button"
              accessibilityLabel="Launch PYQ Practice"
            >
              <View style={[styles.hubIconBox, { backgroundColor: "rgba(0, 162, 230, 0.15)" }]}>
                <MaterialIcons name="assignment-turned-in" size={20} color={colors.secondary} />
              </View>
              <View style={styles.hubCardTextCol}>
                <Text style={styles.hubCardTitle} numberOfLines={1}>PYQ Practice</Text>
                <Text style={styles.hubCardDesc} numberOfLines={1}>AIIMS / ESIC pool</Text>
              </View>
            </TouchableOpacity>

            {/* Card 2: 1-Min Drill */}
            <TouchableOpacity
              style={styles.hubCard}
              activeOpacity={0.8}
              onPress={() => handleHubNavigation("drill")}
              accessibilityRole="button"
              accessibilityLabel="Launch 1-Minute Drill"
            >
              <View style={[styles.hubIconBox, { backgroundColor: "rgba(78, 222, 163, 0.15)" }]}>
                <MaterialIcons name="timer" size={20} color={colors.primary} />
              </View>
              <View style={styles.hubCardTextCol}>
                <Text style={styles.hubCardTitle} numberOfLines={1}>1-Min Drill</Text>
                <Text style={styles.hubCardDesc} numberOfLines={1}>Rapid triage test</Text>
              </View>
            </TouchableOpacity>

            {/* Card 3: Dose Calc */}
            <TouchableOpacity
              style={styles.hubCard}
              activeOpacity={0.8}
              onPress={() => handleHubNavigation("calc")}
              accessibilityRole="button"
              accessibilityLabel="Open Drops per Minute Calculator"
            >
              <View style={[styles.hubIconBox, { backgroundColor: "rgba(150, 153, 255, 0.15)" }]}>
                <MaterialIcons name="calculate" size={20} color={colors.tertiary} />
              </View>
              <View style={styles.hubCardTextCol}>
                <Text style={styles.hubCardTitle} numberOfLines={1}>Dose Calc</Text>
                <Text style={styles.hubCardDesc} numberOfLines={1}>IV drops & mcg/kg</Text>
              </View>
            </TouchableOpacity>

            {/* Card 4: AskAI Tutor */}
            <TouchableOpacity
              style={styles.hubCard}
              activeOpacity={0.8}
              onPress={() => handleHubNavigation("askai")}
              accessibilityRole="button"
              accessibilityLabel="Open AskAI Tutor"
            >
              <View style={[styles.hubIconBox, { backgroundColor: colors.surfaceBright }]}>
                <MaterialIcons name="psychology" size={20} color={colors.onSurface} />
              </View>
              <View style={styles.hubCardTextCol}>
                <Text style={styles.hubCardTitle} numberOfLines={1}>AskAI Tutor</Text>
                <Text style={styles.hubCardDesc} numberOfLines={1}>NORCET rationale</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* ─── 5. TODAY'S FOCUS CARD (DYNAMIC FROM KNOWLEDGE REPO) ──────────── */}
        {focusContent && (
          <View style={styles.focusCard}>
            <View style={styles.focusTopRow}>
              <View style={styles.focusLabelRow}>
                <MaterialIcons name="verified" size={17} color={colors.secondary} style={{ marginRight: 4 }} />
                <Text style={styles.focusLabelText}>{"TODAY'S FOCUS CARD"}</Text>
              </View>
              <View style={styles.focusPill}>
                <Text style={styles.focusPillText}>
                  {(focusContent.concept?.meta?.verificationStatus ?? focusContent.topic.meta.verificationStatus).replace(/_/g, " ")}
                </Text>
              </View>
            </View>

            <Text style={styles.focusHeadline}>
              {focusContent.concept ? `${focusContent.topic.name}: ${focusContent.concept.title}` : focusContent.topic.displayName}
            </Text>
            <Text style={styles.focusBody} numberOfLines={4}>
              {focusContent.concept?.content ||
                focusContent.topic.quickRevision?.definition ||
                "Open the topic in Learn to review structured nursing notes and key takeaways."}
            </Text>

            {focusContent.concept?.keyTakeaways && focusContent.concept.keyTakeaways.length > 0 && (
              <View style={styles.focusChecklistBox}>
                {focusContent.concept.keyTakeaways.slice(0, 3).map((point, idx) => (
                  <View key={idx} style={styles.checkItemRow}>
                    <MaterialIcons name="check-circle" size={16} color={colors.primary} />
                    <Text style={styles.checkItemText}>{point}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Card Footer: Source & test action */}
            <View style={styles.focusFooterRow}>
              <View style={styles.focusCitation}>
                <MaterialIcons name="school" size={14} color={colors.outline} style={{ marginRight: 4 }} />
                <Text style={styles.focusCitationText} numberOfLines={1}>
                  {focusContent.concept?.meta?.source || focusContent.topic.meta.source || focusContent.subject.name}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.focusTestButton}
                activeOpacity={0.8}
                onPress={handleTestFocusConcept}
                accessibilityRole="button"
                accessibilityLabel="Practice this focus concept"
              >
                <Text style={styles.focusTestButtonText}>Test Yourself</Text>
                <MaterialIcons name="arrow-forward" size={16} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ─── 6. REAL READINESS METER (GENUINE METRICS ONLY) ───────────────── */}
        <View style={styles.meterCard}>
          <View style={styles.meterHeaderRow}>
            <View style={styles.meterTitleGroup}>
              <MaterialIcons name="analytics" size={20} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={styles.meterTitle}>NORCET Readiness Meter</Text>
            </View>
            <Text style={styles.meterLiveBadge}>
              {intelligenceLoading ? "Updating..." : "Live Analytics"}
            </Text>
          </View>

          {/* 3 Canonical Gen 2 Metric Columns (ADR-003) */}
          <View style={styles.metricsRow}>
            {/* Metric 1: Individual Question Attempts (Gen 2) */}
            <View style={styles.metricItem}>
              <Text style={styles.metricNumber}>
                {masteryMetrics.totalAttempts}
              </Text>
              <Text style={styles.metricLabel}>Questions Attempted</Text>
              <Text style={[styles.metricSub, { color: colors.primary }]}>
                {masteryMetrics.totalAttempts > 0
                  ? `${masteryMetrics.totalAttempts} Recorded`
                  : "Get Started"}
              </Text>
            </View>

            {/* Metric 2: Accuracy (Gen 2) */}
            <View style={styles.metricItem}>
              <View style={styles.accuracyNumberRow}>
                <Text
                  style={[
                    styles.metricNumber,
                    { color: masteryMetrics.totalAttempts > 0 ? colors.primary : colors.textMuted },
                  ]}
                >
                  {masteryMetrics.totalAttempts > 0 ? masteryMetrics.accuracy : "--"}
                </Text>
                {masteryMetrics.totalAttempts > 0 && (
                  <Text style={[styles.accuracyPercent, { color: colors.primary }]}>%</Text>
                )}
              </View>
              <Text style={styles.metricLabel}>Overall Accuracy</Text>
              <Text
                style={[
                  styles.metricSub,
                  { color: masteryMetrics.totalAttempts > 0 ? colors.secondary : colors.textMuted },
                ]}
              >
                {masteryMetrics.totalAttempts > 0 ? "Target ≥75%" : "Awaiting Data"}
              </Text>
            </View>

            {/* Metric 3: Mastered (Gen 2) */}
            <View style={styles.metricItem}>
              <Text style={[styles.metricNumber, { color: colors.tertiary }]}>
                {masteryMetrics.mastered}
              </Text>
              <Text style={styles.metricLabel}>Concepts Mastered</Text>
              <Text style={[styles.metricSub, { color: colors.tertiary }]}>
                {masteryMetrics.improving > 0
                  ? `${masteryMetrics.improving} In Progress`
                  : "Start Practicing"}
              </Text>
            </View>
          </View>

          {/* Honest Breakdown Strip */}
          <View style={styles.breakdownBox}>
            {subjectBreakdown.length > 0 ? (
              subjectBreakdown.map((item, index) => (
                <View key={item.name} style={[styles.breakdownItem, index > 0 && { marginTop: 10 }]}>
                  <View style={styles.breakdownLabelRow}>
                    <View style={styles.breakdownDotRow}>
                      <View
                        style={[
                          styles.breakdownDot,
                          { backgroundColor: index === 0 ? colors.primary : colors.warning },
                        ]}
                      />
                      <Text style={styles.breakdownName} numberOfLines={1}>{item.name}</Text>
                    </View>
                    <Text
                      style={[
                        styles.breakdownPct,
                        { color: index === 0 ? colors.primary : colors.warning },
                      ]}
                    >
                      {item.accuracy}% Accurate
                    </Text>
                  </View>
                  <View style={styles.breakdownTrack}>
                    <View
                      style={[
                        styles.breakdownFill,
                        {
                          width: `${Math.min(100, Math.max(5, item.accuracy))}%`,
                          backgroundColor: index === 0 ? colors.primary : colors.warning,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))
            ) : (
              <View style={styles.emptyBreakdownContainer}>
                <Text style={styles.emptyBreakdownText}>
                  No quiz history recorded yet. Complete a drill to populate subject analytics.
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* ─── 7. PRACTICE & PROGRESS QUICK CARD ────────────────────────────── */}
        <TouchableOpacity
          style={styles.communityCard}
          activeOpacity={0.85}
          onPress={() => router.push("/(tabs)/practice" as any)}
          accessibilityRole="button"
          accessibilityLabel="Open Practice Hub"
        >
          <View style={styles.communityLeft}>
            <View style={styles.liveIndicatorWrapper}>
              <View style={styles.liveIndicatorCore} />
            </View>

            <View style={styles.communityTexts}>
              <Text style={styles.communityTitle}>Practice & Progress Hub</Text>
              <Text style={styles.communitySubtitle}>
                Choose MCQs, concept checks, or spaced review sessions
              </Text>
            </View>
          </View>

          <View style={styles.remindButton}>
            <MaterialIcons name="arrow-forward" size={20} color={colors.secondary} />
          </View>
        </TouchableOpacity>
      </ScrollView>

      {/* ─── OPTIONAL BOTTOM DOCK (when rendered outside tab navigator) ────── */}
      {onNavigateTab && (
        <View style={[styles.bottomDock, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <TouchableOpacity
            style={styles.dockItem}
            activeOpacity={0.7}
            onPress={() => onNavigateTab("home")}
            accessibilityRole="button"
            accessibilityLabel="Home tab"
          >
            <MaterialIcons name="dashboard" size={22} color={colors.primary} />
            <Text style={[styles.dockLabel, { color: colors.primary }]}>Home</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dockItem}
            activeOpacity={0.7}
            onPress={() => onNavigateTab("learn")}
            accessibilityRole="button"
            accessibilityLabel="Learn tab"
          >
            <MaterialIcons name="menu-book" size={22} color={colors.onSurfaceVariant} />
            <Text style={styles.dockLabel}>Learn</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dockItem}
            activeOpacity={0.7}
            onPress={() => onNavigateTab("practice")}
            accessibilityRole="button"
            accessibilityLabel="Practice tab"
          >
            <MaterialIcons name="ads-click" size={22} color={colors.onSurfaceVariant} />
            <Text style={styles.dockLabel}>Practice</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dockItem}
            activeOpacity={0.7}
            onPress={() => onNavigateTab("toolbox")}
            accessibilityRole="button"
            accessibilityLabel="Toolbox tab"
          >
            <MaterialIcons name="medical-services" size={22} color={colors.onSurfaceVariant} />
            <Text style={styles.dockLabel}>Toolbox</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

// ─── STYLES MATCHING STITCH DESIGN SYSTEM SPECIFICATIONS ──────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface, // #09141E Deep Obsidian Base
  },

  // ─── Header ─────────────────────────────────────────────────────────────
  header: {
    backgroundColor: "rgba(22, 33, 43, 0.94)", // #16212B surfaceContainer with high opacity
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant, // #3C4A42
    zIndex: 50,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  headerInner: {
    height: 60,
    paddingHorizontal: spacing.margin,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  logoMarkContainer: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "rgba(78, 222, 163, 0.15)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(78, 222, 163, 0.3)",
  },
  brandTitles: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  brandTitle: {
    color: colors.onSurface,
    fontSize: 18,
    fontFamily: typography.fonts.headlineBold,
    letterSpacing: -0.3,
  },
  brandDot: {
    color: colors.outlineVariant,
    fontSize: 14,
  },
  brandSubtitle: {
    color: colors.onSurfaceVariant,
    fontSize: 13,
    fontFamily: typography.fonts.bodyMedium,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  targetPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 162, 230, 0.18)", // #00a2e6 / 20
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  targetPillText: {
    color: colors.secondary, // #89CEFF
    fontSize: 11,
    fontFamily: typography.fonts.bodyBold,
    letterSpacing: 0.4,
  },
  avatarButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
  avatarRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: "rgba(78, 222, 163, 0.4)",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },

  // ─── Scroll Container ───────────────────────────────────────────────────
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.margin, // 16px
    paddingTop: 12,
  },

  // ─── 1. Greeting Section ────────────────────────────────────────────────
  greetingSection: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    paddingTop: 4,
  },
  greetingTextContainer: {
    flex: 1,
  },
  greetingTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  greetingTitle: {
    fontSize: 24,
    lineHeight: 32,
    color: colors.onSurface,
    fontFamily: typography.fonts.headlineBold,
    letterSpacing: -0.4,
  },
  greetingEmoji: {
    fontSize: 18,
  },
  greetingMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  targetLabel: {
    color: colors.primary,
    fontSize: 11,
    fontFamily: typography.fonts.bodyBold,
    letterSpacing: 0.5,
  },
  metaDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.outlineVariant,
  },
  streakBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(251, 191, 36, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  streakText: {
    color: colors.warning,
    fontSize: 11,
    fontFamily: typography.fonts.bodyBold,
  },
  calendarButton: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceContainer,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },

  syncWarningBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(251, 191, 36, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.35)",
    borderRadius: radii.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  syncWarningText: {
    flex: 1,
    color: "#FDE68A",
    fontSize: 12,
    fontFamily: typography.fonts.bodyMedium,
    lineHeight: 16,
  },
  syncRetryButton: {
    minHeight: 36,
    paddingHorizontal: 10,
    justifyContent: "center",
    borderRadius: radii.md,
    backgroundColor: "rgba(251, 191, 36, 0.18)",
  },
  syncRetryText: {
    color: colors.warning,
    fontSize: 12,
    fontFamily: typography.fonts.bodyBold,
  },
  // ─── 2. Hero Action Card ────────────────────────────────────────────────
  heroCard: {
    backgroundColor: colors.surfaceContainer, // #16212B
    borderRadius: radii.xl, // 16px
    padding: spacing.md, // 16px
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.borderDefault, // #2A3F55
    position: "relative",
    overflow: "hidden",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  heroAmbientGlow: {
    position: "absolute",
    right: -24,
    top: -24,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: "rgba(78, 222, 163, 0.10)",
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  continueLearningBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(78, 222, 163, 0.15)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.md,
  },
  continueLearningText: {
    color: colors.primary,
    fontSize: 11,
    fontFamily: typography.fonts.bodyBold,
    letterSpacing: 0.4,
  },
  topicStepBadge: {
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  topicStepText: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyMedium,
  },
  heroTitles: {
    marginBottom: 14,
  },
  heroSubject: {
    color: colors.secondary,
    fontSize: 13,
    fontFamily: typography.fonts.bodyMedium,
    marginBottom: 3,
  },
  heroHeadline: {
    color: colors.onSurface,
    fontSize: 19,
    lineHeight: 26,
    fontFamily: typography.fonts.headlineSemiBold,
    letterSpacing: -0.2,
  },
  progressContainer: {
    marginBottom: 14,
  },
  progressLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  progressLabel: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyRegular,
  },
  progressValue: {
    color: colors.primary,
    fontSize: 12,
    fontFamily: typography.fonts.bodyBold,
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: colors.surfaceContainerLowest, // #050F19
    borderRadius: radii.full,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: colors.primaryContainer, // #10B981 Mint fill
    borderRadius: radii.full,
  },
  primaryActionButton: {
    minHeight: 48,
    backgroundColor: colors.primaryContainer, // #10B981 Mint button
    borderRadius: radii.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    ...Platform.select({
      ios: {
        shadowColor: colors.primaryContainer,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 8,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  primaryActionButtonText: {
    color: colors.onPrimaryContainer, // #00422B
    fontSize: 15,
    fontFamily: typography.fonts.headlineBold,
  },

  // ─── 3. Safeguard Mistake Card ──────────────────────────────────────────
  mistakeCard: {
    backgroundColor: colors.surfaceContainerLow, // #121D27
    borderRadius: radii.xl,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  mistakeTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 12,
  },
  mistakeIconBadge: {
    width: 40,
    height: 40,
    borderRadius: radii.lg,
    backgroundColor: "rgba(147, 0, 10, 0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  mistakeTextWrapper: {
    flex: 1,
  },
  mistakeHeaderLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  mistakeTitle: {
    color: colors.onSurface,
    fontSize: 15,
    fontFamily: typography.fonts.headlineSemiBold,
  },
  mistakePill: {
    backgroundColor: "rgba(147, 0, 10, 0.35)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  mistakePillText: {
    color: colors.error,
    fontSize: 10,
    fontFamily: typography.fonts.bodyBold,
  },
  mistakeSubtitle: {
    color: colors.onSurfaceVariant,
    fontSize: 12,
    fontFamily: typography.fonts.bodyRegular,
    marginTop: 3,
  },
  mistakeBottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(5, 15, 25, 0.65)", // #050F19 recessed
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.md,
  },
  mistakeDecayInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  mistakeDecayText: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyMedium,
  },
  mistakeReviewButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.md,
    gap: 3,
  },
  mistakeReviewButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontFamily: typography.fonts.bodyBold,
  },

  // ─── 4. Quick Access Hub ────────────────────────────────────────────────
  sectionBlock: {
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    color: colors.onSurface,
    fontSize: 16,
    fontFamily: typography.fonts.headlineBold,
    letterSpacing: -0.2,
  },
  sectionSubtitleTag: {
    color: colors.outline,
    fontSize: 11,
    fontFamily: typography.fonts.bodyMedium,
  },
  hubGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  hubCard: {
    width: (SCREEN_WIDTH - 32 - 10) / 2,
    minHeight: 60,
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.lg,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  hubIconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  hubCardTextCol: {
    flex: 1,
  },
  hubCardTitle: {
    color: colors.onSurface,
    fontSize: 13,
    fontFamily: typography.fonts.bodyBold,
  },
  hubCardDesc: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyRegular,
    marginTop: 1,
  },

  // ─── 5. Today's Focus Card ─────────────────────────────────────────────
  focusCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.xl,
    padding: spacing.md,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  focusTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  focusLabelRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  focusLabelText: {
    color: colors.secondary,
    fontSize: 11,
    fontFamily: typography.fonts.bodyBold,
    letterSpacing: 0.6,
  },
  focusPill: {
    backgroundColor: "rgba(0, 162, 230, 0.16)",
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radii.full,
  },
  focusPillText: {
    color: colors.secondary,
    fontSize: 10,
    fontFamily: typography.fonts.bodyBold,
  },
  focusHeadline: {
    color: colors.onSurface,
    fontSize: 18,
    fontFamily: typography.fonts.headlineSemiBold,
    marginBottom: 6,
  },
  focusBody: {
    color: colors.onSurfaceVariant,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: typography.fonts.bodyRegular,
    marginBottom: 12,
  },
  focusBodyHighlight: {
    color: colors.primary,
    fontFamily: typography.fonts.bodyBold,
  },
  focusChecklistBox: {
    backgroundColor: "rgba(5, 15, 25, 0.8)",
    borderRadius: radii.md,
    padding: 10,
    gap: 8,
    marginBottom: 12,
  },
  checkItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  checkItemText: {
    color: colors.onSurface,
    fontSize: 12,
    fontFamily: typography.fonts.bodyMedium,
  },
  focusFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  focusCitation: {
    flexDirection: "row",
    alignItems: "center",
  },
  focusCitationText: {
    color: colors.outline,
    fontSize: 11,
    fontFamily: typography.fonts.bodyRegular,
  },
  focusTestButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.md,
  },
  focusTestButtonText: {
    color: colors.onSurface,
    fontSize: 12,
    fontFamily: typography.fonts.bodyBold,
  },

  // ─── 6. Readiness Meter (Progress Dashboard) ───────────────────────────
  meterCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.xl,
    padding: spacing.md,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  meterHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  meterTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
  },
  meterTitle: {
    color: colors.onSurface,
    fontSize: 15,
    fontFamily: typography.fonts.headlineBold,
  },
  meterLiveBadge: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyMedium,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  metricItem: {
    flex: 1,
    backgroundColor: "rgba(5, 15, 25, 0.7)",
    borderRadius: radii.lg,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  metricNumber: {
    color: colors.onSurface,
    fontSize: 22,
    fontFamily: typography.fonts.headlineBold,
  },
  accuracyNumberRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  accuracyPercent: {
    fontSize: 14,
    fontFamily: typography.fonts.headlineBold,
  },
  metricLabel: {
    color: colors.onSurfaceVariant,
    fontSize: 10,
    fontFamily: typography.fonts.bodyRegular,
    textAlign: "center",
    marginTop: 2,
    marginBottom: 3,
  },
  metricSub: {
    fontSize: 10,
    fontFamily: typography.fonts.bodyBold,
  },
  breakdownBox: {
    backgroundColor: "rgba(32, 43, 54, 0.6)", // #202b36
    borderRadius: radii.lg,
    padding: 10,
  },
  emptyBreakdownContainer: {
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyBreakdownText: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyRegular,
    textAlign: "center",
    lineHeight: 16,
  },
  breakdownItem: {},
  breakdownLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 5,
  },
  breakdownDotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  breakdownDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  breakdownName: {
    color: colors.onSurface,
    fontSize: 12,
    fontFamily: typography.fonts.bodyMedium,
    flex: 1,
  },
  breakdownPct: {
    fontSize: 11,
    fontFamily: typography.fonts.bodyBold,
    marginLeft: 6,
  },
  breakdownTrack: {
    height: 6,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radii.full,
    overflow: "hidden",
  },
  breakdownFill: {
    height: "100%",
    borderRadius: radii.full,
  },

  // ─── 7. Community Encouragement Pulse ──────────────────────────────────
  communityCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.xl,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.borderDefault,
  },
  communityLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  liveIndicatorWrapper: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  liveIndicatorCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  liveIndicatorPulse: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "rgba(78, 222, 163, 0.4)",
  },
  communityTexts: {
    flex: 1,
  },
  communityTitle: {
    color: colors.onSurface,
    fontSize: 13,
    fontFamily: typography.fonts.bodyMedium,
  },
  communitySubtitle: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyRegular,
    marginTop: 1,
  },
  remindButton: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: "center",
    justifyContent: "center",
  },

  // ─── Bottom Navigation Dock ─────────────────────────────────────────────
  bottomDock: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(22, 33, 43, 0.94)",
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 10,
  },
  dockItem: {
    alignItems: "center",
    justifyContent: "center",
    minWidth: 48,
    minHeight: 48,
  },
  dockLabel: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: typography.fonts.bodyMedium,
    marginTop: 2,
  },
});
