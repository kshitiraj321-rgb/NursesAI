import React from "react";
import { Tabs } from "expo-router";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { HapticTab } from "@/components/haptic-tab";

/**
 * Tab Layout — SLICE 1 Light-First Design Foundation
 *
 * Three Certified Pillars: Learn (book) · Practice (target) · Toolbox (stethoscope)
 *
 * Design: white tab bar, professional blue active state, muted inactive.
 * Matches the light-first clinical aesthetic established in SLICE 1.
 */
export default function TabLayout() {
  return (
    <Tabs
      initialRouteName="index"
      screenOptions={{
        headerShown: false,
        tabBarButton: (props) => <HapticTab {...props} />,
        tabBarStyle: {
          backgroundColor: "#0F1923",
          borderTopColor: "#2B3B48",
          borderTopWidth: 1,
          height: 80,
          paddingBottom: 10,
          elevation: 0,
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.25,
          shadowRadius: 6,
        },
        tabBarActiveTintColor: "#4EDEA3",
        tabBarInactiveTintColor: "#94A3B8",
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
          fontFamily: "PlusJakartaSans_600SemiBold",
        },
      }}
    >
      {/* HOME — Primary landing dashboard (ADR-001) */}
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color }) => (
            <IconSymbol name="house.fill" size={24} color={color} />
          ),
        }}
      />

      {/* LEARN — Knowledge Backbone: Subject → Topic → Concept */}
      <Tabs.Screen
        name="learn"
        options={{
          title: "Learn",
          tabBarIcon: ({ color }) => (
            <IconSymbol name="book.fill" size={24} color={color} />
          ),
        }}
      />

      {/* PRACTICE — Active retrieval and learning loops */}
      <Tabs.Screen
        name="practice"
        options={{
          title: "Practice",
          tabBarIcon: ({ color }) => (
            <IconSymbol name="target" size={24} color={color} />
          ),
        }}
      />

      {/* TOOLBOX — Deterministic clinical utility */}
      <Tabs.Screen
        name="toolbox"
        options={{
          title: "Toolbox",
          tabBarIcon: ({ color }) => (
            <IconSymbol name="stethoscope" size={24} color={color} />
          ),
        }}
      />

      {/* ASK AI — Accessible via Home and contextual actions, hidden from tab bar */}
      <Tabs.Screen
        name="askai"
        options={{
          href: null,
        }}
      />

      {/* PROGRESS — Accessible via Home, Practice, and Profile, hidden from tab bar */}
      <Tabs.Screen
        name="progress"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}