import { useRouter } from "expo-router";
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Text,
  TextInput,
  TouchableOpacity,
  View,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { auth } from "../firebase";
import { PrimaryButton } from "../components/ui/PrimaryButton";
import { SecondaryButton } from "../components/ui/SecondaryButton";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailFormat(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export default function Login() {
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const router = useRouter();

  const clearMessages = () => {
    setError(null);
    setSuccessMsg(null);
  };

  const toggleMode = () => {
    setIsLoginMode((prev) => !prev);
    setIsPasswordVisible(false);
    clearMessages();
  };

  const validate = (isSignup = false) => {
    clearMessages();
    if (!email.trim()) {
      setError("Please enter your email address.");
      return false;
    }
    if (!isValidEmailFormat(email)) {
      setError("Please enter a valid email address.");
      return false;
    }
    if (!password) {
      setError("Please enter your password.");
      return false;
    }
    if (isSignup && password.length < 6) {
      setError("Password must be at least 6 characters.");
      return false;
    }
    return true;
  };

  const login = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.replace("/(tabs)" as any);
    } catch (e: any) {
      if (e.code === "auth/invalid-credential" || e.code === "auth/user-not-found" || e.code === "auth/wrong-password") {
        setError("Invalid email or password.");
      } else if (e.code === "auth/too-many-requests") {
        setError("Too many failed attempts. Please try again later.");
      } else if (e.code === "auth/network-request-failed") {
        setError("Network connection failed. Please check your internet.");
      } else {
        setError(e.message || "An error occurred during sign in.");
      }
    } finally {
      setLoading(false);
    }
  };

  const signup = async () => {
    if (!validate(true)) return;
    setLoading(true);
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password);
      router.replace("/(tabs)" as any);
    } catch (e: any) {
      if (e.code === "auth/email-already-in-use") {
        setError("An account already exists with this email.");
      } else if (e.code === "auth/invalid-email") {
        setError("Please enter a valid email address.");
      } else if (e.code === "auth/weak-password") {
        setError("Password is too weak. Please use at least 6 characters.");
      } else {
        setError(e.message || "An error occurred during account creation.");
      }
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    clearMessages();
    if (!email.trim()) {
      setError("Please enter your email address to reset your password.");
      return;
    }
    if (!isValidEmailFormat(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setSuccessMsg("Password reset email sent. Please check your inbox.");
    } catch (e: any) {
      if (e.code === "auth/invalid-email") {
        setError("Invalid email address.");
      } else if (e.code === "auth/user-not-found" || e.code === "auth/missing-email") {
        setError("No account found with this email.");
      } else if (e.code === "auth/network-request-failed") {
        setError("Network connection failed.");
      } else {
        setError(e.message || "An error occurred during password reset.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#09141E]">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
          keyboardShouldPersistTaps="handled"
        >
        <View className="p-6 flex-1 justify-center max-w-md w-full self-center">
          <View className="mb-8 items-start">
            <View className="w-14 h-14 rounded-2xl bg-[#0B1320] border border-[#1F3144] items-center justify-center mb-4 overflow-hidden">
              <Image
                source={require("../assets/images/app-icon.png")}
                className="w-14 h-14"
                resizeMode="cover"
                accessibilityLabel="NurseAI logo"
              />
            </View>
            <Text className="text-[#4EDEA3] text-xs font-bold uppercase tracking-widest mb-1.5 font-sans">
              Clinical Education Companion
            </Text>
            <Text className="text-[#D8E4F2] text-3xl font-bold tracking-tight mb-2 font-sans">
              {isLoginMode ? "NurseAI" : "Create Account"}
            </Text>
            <Text className="text-[#94A3B8] text-base leading-relaxed font-sans">
              {isLoginMode 
                ? "Sign in to access your professional nursing education resources and personalized mastery tracking." 
                : "Join NurseAI to track your mastery, identify knowledge gaps, and prepare for exams."}
            </Text>
          </View>

          {error && (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              className="bg-[#2C1215] border border-[#F87171]/60 rounded-xl p-3.5 mb-6"
            >
              <Text className="text-[#FECACA] text-sm font-medium">
                {error}
              </Text>
            </View>
          )}
          
          {successMsg && (
            <View
              accessibilityLiveRegion="polite"
              className="bg-[#0B2A22] border border-[#4EDEA3]/60 rounded-xl p-3.5 mb-6"
            >
              <Text className="text-[#6FFBBE] text-sm font-medium">
                {successMsg}
              </Text>
            </View>
          )}

          <View className="mb-4">
            <Text 
              nativeID="email-label"
              className="text-navy dark:text-slate-50 text-sm font-semibold mb-1.5 font-sans"
            >
              Email Address
            </Text>
            <TextInput
              accessibilityLabelledBy="email-label"
              accessibilityLabel="Email address"
              placeholder="Enter your email"
              placeholderTextColor="#94A3B8"
              value={email}
              onChangeText={setEmail}
              className="bg-surface dark:bg-slate-800 text-navy dark:text-slate-50 p-4 rounded-2xl text-base border border-border-subtle dark:border-slate-700 min-h-[54px] font-sans"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              editable={!loading}
            />
          </View>

          <View className="mb-6">
            <Text 
              nativeID="password-label"
              className="text-navy dark:text-slate-50 text-sm font-semibold mb-1.5 font-sans"
            >
              Password
            </Text>
            <View className="flex-row items-center bg-surface dark:bg-slate-800 rounded-2xl border border-border-subtle dark:border-slate-700 min-h-[54px]">
              <TextInput
                testID="password-input"
                accessibilityLabelledBy="password-label"
                accessibilityLabel="Password"
                placeholder="Enter your password"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!isPasswordVisible}
                value={password}
                onChangeText={setPassword}
                className="flex-1 text-navy dark:text-slate-50 px-4 py-4 text-base font-sans"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete={isLoginMode ? "current-password" : "new-password"}
                textContentType={isLoginMode ? "password" : "newPassword"}
                returnKeyType="go"
                onSubmitEditing={isLoginMode ? login : signup}
                editable={!loading}
              />
              <TouchableOpacity
                testID="toggle-password-visibility"
                onPress={() => setIsPasswordVisible((prev) => !prev)}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel={isPasswordVisible ? "Hide password" : "Show password"}
                accessibilityHint="Toggles password visibility"
                accessibilityState={{ disabled: loading }}
                className="w-12 h-12 items-center justify-center mr-1"
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              >
                <Ionicons
                  name={isPasswordVisible ? "eye-off-outline" : "eye-outline"}
                  size={22}
                  color="#9FB0C3"
                />
              </TouchableOpacity>
            </View>
            
            {isLoginMode && (
              <View className="items-end mt-2">
                <TouchableOpacity 
                  onPress={resetPassword} 
                  disabled={loading}
                  className="p-2 -mr-2"
                  accessibilityRole="button"
                  accessibilityLabel="Reset password"
                >
                  <Text className="text-clinical-teal dark:text-teal-400 text-sm font-medium font-sans">
                    Forgot password?
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View className="mt-2 space-y-3 gap-3">
            {isLoginMode ? (
              <>
                <PrimaryButton
                  label="Sign In"
                  onPress={login}
                  loading={loading}
                  disabled={loading}
                  variant="primary"
                />
                <SecondaryButton
                  label="Create Account"
                  onPress={toggleMode}
                  disabled={loading}
                />
              </>
            ) : (
              <>
                <PrimaryButton
                  label="Create Account"
                  onPress={signup}
                  loading={loading}
                  disabled={loading}
                  variant="primary"
                />
                <SecondaryButton
                  label="Back to Sign In"
                  onPress={toggleMode}
                  disabled={loading}
                />
              </>
            )}
          </View>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}