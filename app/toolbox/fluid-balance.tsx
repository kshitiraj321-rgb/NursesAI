import React, { useState } from "react";
import { View, Text, TextInput } from "react-native";
import { calcFluidBalance, type CalcResult } from "../../utils/calculators";
import { AppScreen } from "../../components/ui/AppScreen";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import { Pill } from "../../components/ui/Pill";

export default function FluidBalanceScreen() {
  const [intakeMl, setIntakeMl] = useState("");
  const [outputMl, setOutputMl] = useState("");
  const [result, setResult] = useState<CalcResult | null>(null);

  const handleCalculate = () => {
    setResult(calcFluidBalance(parseFloat(intakeMl), parseFloat(outputMl)));
  };

  const handleReset = () => {
    setIntakeMl("");
    setOutputMl("");
    setResult(null);
  };

  return (
    <AppScreen scrollable edges={["top", "bottom"]}>
      <View className="mb-6 bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-800 rounded-2xl p-4">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-xl font-bold text-navy dark:text-white tracking-tight font-sans">
            Fluid Balance Calculator
          </Text>
          <Pill label="MEDIUM RISK" variant="warning" size="sm" />
        </View>
        <Text className="text-slate-500 dark:text-slate-400 text-xs leading-5 font-sans">
          Deterministic net intake minus output calculation (mL). AI is never used.
        </Text>
      </View>

      <View className="bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-800 rounded-2xl p-5 mb-6 space-y-4">
        <View>
          <Text className="text-navy dark:text-white font-bold mb-2 text-xs uppercase tracking-wider font-sans">
            Total Intake (mL)
          </Text>
          <TextInput
            accessibilityLabel="Total fluid intake in milliliters"
            className="bg-warm-bg dark:bg-slate-950 text-navy dark:text-white p-4 rounded-xl border border-border-subtle dark:border-slate-800 text-base font-semibold font-sans"
            placeholder="e.g. 2400"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={intakeMl}
            onChangeText={(text) => {
              setIntakeMl(text);
              setResult(null);
            }}
          />
        </View>

        <View className="mt-4">
          <Text className="text-navy dark:text-white font-bold mb-2 text-xs uppercase tracking-wider font-sans">
            Total Output (mL)
          </Text>
          <TextInput
            accessibilityLabel="Total fluid output in milliliters"
            className="bg-warm-bg dark:bg-slate-950 text-navy dark:text-white p-4 rounded-xl border border-border-subtle dark:border-slate-800 text-base font-semibold font-sans"
            placeholder="e.g. 1800"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            value={outputMl}
            onChangeText={(text) => {
              setOutputMl(text);
              setResult(null);
            }}
          />
        </View>

        <View className="pt-3 gap-2">
          <PrimaryButton label="Calculate Balance" onPress={handleCalculate} />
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
                Net Fluid Balance
              </Text>
              <View className="flex-row items-baseline mb-4">
                <Text className="text-5xl font-extrabold text-clinical-pine dark:text-teal-400 mr-2 font-sans">
                  {result.value > 0 ? `+${result.value}` : result.value}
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
                    Notice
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

      <View className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-4 mb-6">
        <Text className="text-amber-800 dark:text-amber-400 font-bold text-xs mb-1 uppercase tracking-wider font-sans">
          Educational & Clinical Disclaimer
        </Text>
        <Text className="text-amber-700/90 dark:text-amber-300/80 text-xs leading-5 font-sans">
          Insensible losses are not included in this basic calculation. Interpret intake/output
          balance alongside clinical assessment and institutional guidelines.
        </Text>
      </View>
    </AppScreen>
  );
}
