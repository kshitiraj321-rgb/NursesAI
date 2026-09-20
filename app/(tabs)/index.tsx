import { useRouter, useFocusEffect } from "expo-router";
import { onAuthStateChanged } from "firebase/auth";
import { collection, query, where, getCountFromServer } from "firebase/firestore";
import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { AppScreen } from "../../components/ui/AppScreen";

import HomeHeader from "../../components/Home/HomeHeader";
import DailyFocusCard from "../../components/Home/DailyFocusCard";
import ProgressCard from "../../components/Home/ProgressCard";
import QuickActions from "../../components/Home/QuickActions";
import ToolboxWidget from "../../components/Home/ToolboxWidget";
import AskAIFAB from "../../components/Home/AskAIFAB";

import { auth, db } from "../../firebase";
import { useIntelligenceContext } from "../../context/IntelligenceContext";

export default function HomeScreen() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [mistakeCount, setMistakeCount] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const fetchMistakes = async () => {
        if (!user) return;
        try {
          const q = query(collection(db, "users", user.uid, "mistakeBank"), where("mastered", "==", false));
          const snap = await getCountFromServer(q);
          if (isMounted) setMistakeCount(snap.data().count);
        } catch (err) {
          console.log(err);
        }
      };
      fetchMistakes();
      return () => { isMounted = false; };
    }, [user])
  );

  useEffect(() => {
    return onAuthStateChanged(auth, setUser);
  }, []);

  const { data: intelligenceData } = useIntelligenceContext();
  const recommendedTopic = intelligenceData.recommendedTopic || "";
  const globalAccuracy = parseFloat(intelligenceData.globalAccuracy || "0");

  const handleNextActionPress = () => {
    if (mistakeCount && mistakeCount > 0) {
      // Not in tabs layout currently, standard push
      router.push("/mistake-bank" as any);
    } else if (recommendedTopic) {
      router.push({ pathname: "/quiz" as any, params: { type: "pyq", topic: recommendedTopic } });
    } else {
      router.push("/(tabs)/learn" as any);
    }
  };

  return (
    <View className="flex-1 bg-surface-cream">
      <View className="absolute top-0 left-0 right-0 h-72 bg-surface-charcoal" />

      <AppScreen scrollable edges={["top"]} contentStyle={{ paddingHorizontal: 0, paddingBottom: 60, backgroundColor: 'transparent' }}>
        <HomeHeader user={user} />

        <View className="px-4">
          <DailyFocusCard
            recommendedTopic={recommendedTopic}
            mistakeCount={mistakeCount || 0}
            onPress={handleNextActionPress}
          />

          <ProgressCard
            globalAccuracy={globalAccuracy}
            totalAttempts={intelligenceData.totalAttempts}
          />

          <QuickActions recommendedTopic={recommendedTopic} />

          <ToolboxWidget />
        </View>
      </AppScreen>

      <AskAIFAB onPress={() => router.push("/(tabs)/askai" as any)} />
    </View>
  );
}

