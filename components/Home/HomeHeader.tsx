import React from 'react';
import { View, Text, Image, TouchableOpacity } from 'react-native';
import { signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import { useRouter } from 'expo-router';

export default function HomeHeader({ user }: { user: any }) {
  const router = useRouter();
  const userName = user?.displayName ? user.displayName.split(" ")[0] : "Nurse";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening";

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.replace("/login" as any);
    } catch {}
  };

  return (
    <View className="px-4 pt-8 pb-16">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center space-x-3">
          <Image
            source={require("../../assets/images/nurse-avatar.png")}
            className="w-12 h-12 rounded-full border border-surface-paper/20"
          />
          <View>
            <Text className="text-surface-cream/80 text-[10px] font-sans tracking-widest uppercase mb-0.5">{greeting}</Text>
            <Text className="text-surface-paper text-2xl font-serif-semibold">Welcome, {userName}</Text>
          </View>
        </View>

        <TouchableOpacity onPress={handleLogout} className="bg-surface-paper/10 px-4 py-2 rounded-full border border-surface-paper/20">
          <Text className="text-surface-paper text-xs font-sans font-semibold">Logout</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
