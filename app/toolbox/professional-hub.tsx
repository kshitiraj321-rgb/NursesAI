import React, { useState, useEffect, useCallback } from "react";
import { View, Text, ScrollView, TouchableOpacity } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  listProfessionalModulesByCategory,
  type ProfessionalModule,
} from "../../data/professional/cpdCatalog";
import { useAuth } from "../../context/AuthContext";
import { AppScreen } from "../../components/ui/AppScreen";
import { AppHeader } from "../../components/ui/AppHeader";
import { Pill } from "../../components/ui/Pill";

const TOTAL_MODULES = listProfessionalModulesByCategory().length;

function selfStudyKeyForUser(uid: string): string {
  return `nurseai_cpd_self_study_${uid}`;
}

const CATEGORIES: ("ALL" | ProfessionalModule["category"])[] = [
  "ALL",
  "DOCUMENTATION",
  "INFECTION_PREVENTION",
  "PATIENT_SAFETY",
  "PROCEDURE_EDUCATION",
  "CAREER_DEVELOPMENT",
];

export default function ProfessionalHubScreen() {
  const { uid } = useAuth();
  const storageKey = selfStudyKeyForUser(uid || "guest");
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | ProfessionalModule["category"]>("ALL");
  const [selectedModule, setSelectedModule] = useState<ProfessionalModule | null>(null);
  const [reviewedIds, setReviewedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!active) return;
        if (!raw) {
          setReviewedIds({});
          return;
        }
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          setReviewedIds(parsed as Record<string, boolean>);
        } else {
          setReviewedIds({});
        }
      })
      .catch(() => {
        if (active) setReviewedIds({});
      });
    return () => {
      active = false;
    };
  }, [storageKey]);

  const toggleReviewed = useCallback(
    (moduleId: string) => {
      setReviewedIds((prev) => {
        const next = { ...prev, [moduleId]: !prev[moduleId] };
        void AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [storageKey]
  );

  const reviewedCount = listProfessionalModulesByCategory().filter((m) => reviewedIds[m.id]).length;

  const modules =
    selectedCategory === "ALL"
      ? listProfessionalModulesByCategory()
      : listProfessionalModulesByCategory(selectedCategory);

  return (
    <AppScreen scrollable edges={["top", "bottom"]}>
      <AppHeader
        title="Working Nurse Hub"
        subtitle="Personal Self-Study Log"
        showBack
      />

      {/* Personal Self-Study Progress Banner */}
      <View className="mb-4 bg-[#16212B] border border-[#1F3144] rounded-2xl p-4 flex-row items-center justify-between">
        <View className="flex-1 mr-3">
          <Text className="text-[#4EDEA3] text-[10px] font-bold uppercase tracking-wider mb-1 font-sans">
            Personal Self-Study Log — Unaccredited Drafts (Not Statutory CNE/CPD)
          </Text>
          <Text className="text-[#D8E4F2] text-sm font-bold font-sans">
            {reviewedCount} / {TOTAL_MODULES} reviewed
          </Text>
        </View>
        <Pill
          label={`${reviewedCount}/${TOTAL_MODULES}`}
          variant={reviewedCount === TOTAL_MODULES ? "success" : "info"}
          size="sm"
        />
      </View>

      {/* Governance Notice */}
      <View
        className="mb-5 bg-[#241A09] border border-[#D97706] rounded-2xl p-4"
        accessibilityRole="alert"
      >
        <Text className="text-[#FDE68A] font-bold text-xs uppercase tracking-wider mb-1 font-sans">
          Educational Drafts — Pending Human Clinical Review
        </Text>
        <Text className="text-[#FEF3C7] text-xs leading-5 font-sans">
          All modules below carry status REVIEW_REQUIRED and remain unpublished. They do NOT
          grant CPD accreditation, statutory CNE hours, or certificates.
        </Text>
      </View>

      {/* Category Filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-4"
        contentContainerStyle={{ gap: 8 }}
      >
        {CATEGORIES.map((cat) => {
          const active = cat === selectedCategory;
          return (
            <TouchableOpacity
              key={cat}
              onPress={() => {
                setSelectedCategory(cat);
                setSelectedModule(null);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Filter by ${cat.replace(/_/g, " ")}`}
              className={`px-3.5 py-2 rounded-full border ${
                active
                  ? "bg-[#4EDEA3]/20 border-[#4EDEA3]"
                  : "bg-[#16212B] border-[#1F3144]"
              }`}
            >
              <Text
                className={`text-[11px] font-bold ${
                  active ? "text-[#4EDEA3]" : "text-[#94A3B8]"
                }`}
              >
                {cat.replace(/_/g, " ")}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Module List */}
      <View className="gap-3 mb-5">
        {modules.map((mod) => {
          const isSelected = selectedModule?.id === mod.id;
          const isReviewed = Boolean(reviewedIds[mod.id]);
          return (
            <TouchableOpacity
              key={mod.id}
              onPress={() => setSelectedModule(mod)}
              accessibilityRole="button"
              accessibilityLabel={`Open details for ${mod.title}${isReviewed ? ", marked reviewed" : ""}`}
              className={`bg-[#16212B] rounded-2xl p-4 border ${
                isSelected ? "border-[#4EDEA3]" : "border-[#1F3144]"
              }`}
            >
              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="text-[#89CEFF] text-[10px] font-bold uppercase tracking-wider flex-1 mr-2">
                  {mod.category.replace(/_/g, " ")} • {mod.estimatedMinutes} min
                </Text>
                <Pill
                  label="REVIEW REQUIRED"
                  variant="warning"
                  size="sm"
                />
              </View>
              <Text className="text-[#D8E4F2] text-sm font-bold mb-1 font-sans">
                {mod.title}
              </Text>
              <Text className="text-[#94A3B8] text-xs leading-5 font-sans mb-3">
                {mod.summary}
              </Text>
              <TouchableOpacity
                onPress={() => toggleReviewed(mod.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isReviewed }}
                accessibilityLabel={`Mark ${mod.title} as reviewed in personal self-study log`}
                className={`self-start px-3 py-1.5 rounded-lg border ${
                  isReviewed
                    ? "bg-[#4EDEA3]/20 border-[#4EDEA3]"
                    : "bg-[#09141E] border-[#2A3F55]"
                }`}
              >
                <Text
                  className={`text-[11px] font-bold ${
                    isReviewed ? "text-[#4EDEA3]" : "text-[#D8E4F2]"
                  }`}
                >
                  {isReviewed ? "✓ Reviewed (Self-Study)" : "Mark Reviewed"}
                </Text>
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Module Detail View */}
      {selectedModule && (
        <View className="bg-[#121D27] border border-[#2A3F55] rounded-2xl p-5 mb-8">
          <Text className="text-[#4EDEA3] text-[10px] font-bold uppercase tracking-widest mb-1">
            Module Detail (Unpublished Draft)
          </Text>
          <Text className="text-[#D8E4F2] text-base font-bold mb-2">
            {selectedModule.title}
          </Text>
          <Text className="text-[#BBCABF] text-xs leading-5 mb-3">
            {selectedModule.summary}
          </Text>
          <View className="bg-[#16212B] border border-[#1F3144] rounded-xl p-3 mb-3">
            <Text className="text-[#94A3B8] text-[10px] font-bold uppercase mb-1">
              Audience & Duration
            </Text>
            <Text className="text-[#D8E4F2] text-xs">
              {selectedModule.audience.replace(/_/g, " ")} • ~{selectedModule.estimatedMinutes}{" "}
              minutes
            </Text>
          </View>
          <View className="bg-[#16212B] border border-[#1F3144] rounded-xl p-3 mb-3">
            <Text className="text-[#94A3B8] text-[10px] font-bold uppercase mb-1">
              Source Reference
            </Text>
            <Text className="text-[#D8E4F2] text-xs leading-5">
              {selectedModule.sourceReference}
            </Text>
          </View>
          <View className="bg-[#241A09] border border-[#D97706]/50 rounded-xl p-3">
            <Text className="text-[#FDE68A] text-[11px] font-bold mb-1">
              Status: {selectedModule.verificationStatus} • Published: No
            </Text>
            <Text className="text-[#FEF3C7] text-xs leading-5">
              {selectedModule.disclaimer}
            </Text>
          </View>
        </View>
      )}
    </AppScreen>
  );
}
