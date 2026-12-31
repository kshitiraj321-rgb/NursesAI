import React, { useState } from "react";
import { View, Text, TextInput } from "react-native";
import { calcDrugDosage, type CalcResult } from "../../utils/calculators";
import { AppScreen } from "../../components/ui/AppScreen";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import { Pill } from "../../components/ui/Pill";
import { AnimatedPressable } from "../../components/ui/AnimatedPressable";

const DOSE_UNITS = ["mg", "mcg", "g", "units"] as const;

export default function DrugDosageScreen() {
  const [orderedDose, setOrderedDose] = useState("");
  const [availableDose, setAvailableDose] = useState("");
  const [availableVolumeMl, setAvailableVolumeMl] = useState("");
  const [doseUnit, setDoseUnit] = useState<(typeof DOSE_UNITS)[number]>("mg");
  const [result, setResult] = useState<CalcResult | null>(null);

  const handleCalculate = () => {
    setResult(
      calcDrugDosage(
        parseFloat(orderedDose),
        parseFloat(availableDose),
        parseFloat(availableVolumeMl),
        doseUnit
      )
    );
  };

  const handleReset = () => {
    setOrderedDose("");
    setAvailableDose("");
    setAvailableVolumeMl("");
    setDoseUnit("mg");
    setResult(null);
  };

  return (
    <AppScreen scrollable edges={["top", "bottom"]}>
      <View className="mb-6 bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-800 rounded-2xl p-4">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-xl font-bold text-navy dark:text-white tracking-tight font-sans">
            Drug Dosage Calculator
          </Text>
          <Pill label="HIGH RISK" variant="error" size="sm" />
        </View>
        <Text className="text-slate-500 dark:text-slate-400 text-xs leading-5 font-sans">
          Deterministic volume calculation: (Ordered ÷ Available) × Volume (mL). Ensure both doses
          use the exact same unit. AI is never used.
        </Text>
      </View>

      <View className="bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-800 rounded-2xl p-5 mb-6 space-y-4">
        <View>
          <Text className="text-navy dark:text-white font-bold mb-2 text-xs uppercase tracking-wider font-sans">
            Dose Unit (must match for ordered & available)
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {DOSE_UNITS.map((unit) => {
              const selected = unit === doseUnit;
              return (
                <AnimatedPressable
                  key={unit}
                  onPress={() => {
                    setDoseUnit(unit);
                    setResult(null);
                  }}
                  activeScale={0.98}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Select unit ${unit}`}
                  className={`px-4 py-2.5 rounded-xl border ${
                    selected
                      ? "bg-clinical-pine/10 border-clinical-pine dark:bg-teal-500/10 dark:border-teal-500"
                      : "bg-warm-bg dark:bg-slate-950 border-border-subtle dark:border-slate-800"
                  }`}
                >
                  <Text
                    className={`font-bold text-xs font-sans ${
                      selected ? "text-clinical-pine dark:text-teal-400" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {unit}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </View>
        </View>

        <View className="mt-4">
          <Text className="text-navy dark:text-white font-bold mb-2 text-xs uppercase tracking-wider font-sans">
            Ordered Dose ({doseUnit})
          </Text>
          <TextInput
            accessibilityLabel={`Ordered dose in ${doseUnit}`}
            className="bg-warm-bg dark:bg-slate-950 text-navy dark:text-white p-4 rounded-xl border border-border-subtle dark:border-slate-800 text-base font-semibold font-sans"
            placeholder="e.g. 500"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={orderedDose}
            onChangeText={(text) => {
              setOrderedDose(text);
              setResult(null);
            }}
          />
        </View>

        <View className="mt-4">
          <Text className="text-navy dark:text-white font-bold mb-2 text-xs uppercase tracking-wider font-sans">
            Available Strength ({doseUnit})
          </Text>
          <TextInput
            accessibilityLabel={`Available strength in ${doseUnit}`}
            className="bg-warm-bg dark:bg-slate-950 text-navy dark:text-white p-4 rounded-xl border border-border-subtle dark:border-slate-800 text-base font-semibold font-sans"
            placeholder="e.g. 250"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={availableDose}
            onChangeText={(text) => {
              setAvailableDose(text);
              setResult(null);
            }}
          />
        </View>

        <View className="mt-4">
          <Text className="text-navy dark:text-white font-bold mb-2 text-xs uppercase tracking-wider font-sans">
            Available Volume (mL)
          </Text>
          <TextInput
            accessibilityLabel="Available volume in milliliters"
            className="bg-warm-bg dark:bg-slate-950 text-navy dark:text-white p-4 rounded-xl border border-border-subtle dark:border-slate-800 text-base font-semibold font-sans"
            placeholder="e.g. 5"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={availableVolumeMl}
            onChangeText={(text) => {
              setAvailableVolumeMl(text);
              setResult(null);
            }}
          />
        </View>

        <View className="pt-3 gap-2">
          <PrimaryButton label="Calculate Volume" onPress={handleCalculate} />
          <PrimaryButton label="Reset" variant="outline" onPress={handleReset} />
        </View>
      </View>

      {result && (
        <View className="mb-6" accessibilityLiveRegion="polite">
          {!result.ok ? (
            <View
              accessibilityRole="alert"
              className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-4"
            >
              <Text className="text-rose-700 dark:text-rose-400 font-bold text-sm mb-1 font-sans">
                Validation Notice
              </Text>
              <Text className="text-rose-600 dark:text-rose-300 text-xs leading-5 font-sans">
                {result.error}
              </Text>
            </View>
          ) : (
            <View className="bg-white dark:bg-slate-900 border-2 border-clinical-pine/30 dark:border-teal-500/50 rounded-2xl p-5">
              <Text className="text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider mb-2 font-sans">
                Volume to Administer
              </Text>
              <View className="flex-row items-baseline mb-4">
                <Text className="text-5xl font-extrabold text-clinical-pine dark:text-teal-400 mr-2 font-sans">
                  {result.value}
                </Text>
                <Text className="text-xl font-bold text-slate-700 dark:text-slate-200 font-sans">
                  {result.unit}
                </Text>
              </View>
              <View className="bg-warm-bg dark:bg-slate-950 p-3 rounded-xl border border-border-subtle dark:border-slate-800 mb-3">
                <Text className="text-slate-500 dark:text-slate-400 text-[11px] font-semibold mb-1 font-sans">
                  Formula used:
                </Text>
                <Text className="text-slate-700 dark:text-slate-300 font-mono text-xs">
                  {result.formulaDisplay}
                </Text>
              </View>
              {result.warning && (
                <View className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 p-3.5 rounded-xl">
                  <Text className="text-amber-800 dark:text-amber-400 font-bold text-xs mb-1 font-sans">
                    Double-Check Notice
                  </Text>
                  <Text className="text-amber-700 dark:text-amber-300 text-xs leading-5 font-sans">
                    {result.warning}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      <View className="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-4 mb-6">
        <Text className="text-rose-800 dark:text-rose-400 font-bold text-xs mb-1 uppercase tracking-wider font-sans">
          High-Alert Medication Safety Disclaimer
        </Text>
        <Text className="text-rose-700/90 dark:text-rose-300/80 text-xs leading-5 font-sans">
          Educational reference aid only. Always verify the prescriber order, drug label, unit
          conversions, and perform an independent double-check per institutional policy before
          administering any medication.
        </Text>
      </View>
    </AppScreen>
  );
}
