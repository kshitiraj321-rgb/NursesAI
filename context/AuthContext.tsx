import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { User, onAuthStateChanged } from "firebase/auth";
import { auth } from "../firebase";
import { View, ActivityIndicator } from "react-native";
import { practiceRepository } from "../data/practice/repository";

export type HydrationStatus = "idle" | "loading" | "ready" | "error";

export interface AuthContextType {
  user: User | null;
  loading: boolean;
  uid: string | null;
  hydrationStatus: HydrationStatus;
  hydrationError: Error | null;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  uid: null,
  hydrationStatus: "idle",
  hydrationError: null,
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [hydrationStatus, setHydrationStatus] = useState<HydrationStatus>("idle");
  const [hydrationError, setHydrationError] = useState<Error | null>(null);
  const authGenerationRef = useRef(0);

  useEffect(() => {
    let isMounted = true;

    const unsub = onAuthStateChanged(auth, (u) => {
      const generation = ++authGenerationRef.current;

      if (!u) {
        practiceRepository.clearLocalCache();
        setUser(null);
        setHydrationStatus("idle");
        setHydrationError(null);
        setLoading(false);
        return;
      }

      // Firebase Auth initialization is complete; do not block app boot on Firestore hydration.
      setUser(u);
      setLoading(false);
      setHydrationStatus("loading");
      setHydrationError(null);

      // Hydrate practice progress asynchronously in the background.
      void practiceRepository
        .loadUserProgress(u.uid)
        .then((result) => {
          if (!isMounted || authGenerationRef.current !== generation) {
            return;
          }
          if (result.success) {
            setHydrationStatus("ready");
            setHydrationError(null);
          } else {
            setHydrationStatus("error");
            setHydrationError(
              result.error ?? new Error("Failed to load user progress.")
            );
          }
        })
        .catch((err) => {
          if (!isMounted || authGenerationRef.current !== generation) {
            return;
          }
          setHydrationStatus("error");
          setHydrationError(
            err instanceof Error ? err : new Error("Failed to load user progress.")
          );
        });
    });

    return () => {
      isMounted = false;
      authGenerationRef.current += 1;
      unsub();
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        uid: user ? user.uid : null,
        hydrationStatus,
        hydrationError,
      }}
    >
      {children}
      {loading && (
        <View className="absolute inset-0 bg-slate-50 dark:bg-slate-900 justify-center items-center z-50 flex-1">
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      )}
    </AuthContext.Provider>
  );
};
