import { Ionicons } from "@expo/vector-icons";
import { isAxiosError } from "axios";
import { useLocalSearchParams } from "expo-router";
import {
  addDoc,
  collection,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Text, TouchableOpacity, View } from "react-native";
import { auth, db } from "../../firebase";

import AskAIHeader from "../../components/AskAI/AskAIHeader";
import ChatBubble from "../../components/AskAI/ChatBubble";
import ChatBubbleV2 from "../../components/AskAI/ChatBubbleV2";
import ChatInput from "../../components/AskAI/ChatInput";
import TypingIndicator from "../../components/AskAI/TypingIndicator";
import { fetchAskAIV2 } from "../../utils/api/askaiV2";

const createMessageId = (suffix: string): string =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${suffix}`;

const getAskAIErrorMessage = (error: unknown): string => {
  const status = isAxiosError(error)
    ? error.response?.status
    : (error as { response?: { status?: number }; statusCode?: number })?.response?.status ??
      (error as { statusCode?: number })?.statusCode;
  const code = isAxiosError(error)
    ? error.code
    : (error as { code?: string })?.code;
  const rawMessage = error instanceof Error ? error.message.toLowerCase() : "";

  if (status === 401 || status === 403) {
    return "Authentication expired or access was denied. Please sign in again and retry.";
  }
  if (status === 429) {
    return "Too many requests right now. Please wait a moment and tap Retry.";
  }
  if (code === "ECONNABORTED" || code === "ETIMEDOUT" || rawMessage.includes("timeout")) {
    return "The request timed out while verifying clinical evidence. Please tap Retry.";
  }
  if (typeof status === "number" && status >= 500) {
    return "The grounded AskAI service is temporarily unavailable. Please tap Retry in a moment.";
  }
  return "Unable to retrieve a verified response right now. Please tap Retry.";
};

const formatTime = (timestamp: any): string => {
  if (!timestamp) return "";
  let date: Date;
  if (typeof timestamp.toDate === "function") {
    date = timestamp.toDate();
  } else if (timestamp instanceof Date) {
    date = timestamp;
  } else if (typeof timestamp === "number" || typeof timestamp === "string") {
    date = new Date(timestamp);
  } else {
    return "";
  }
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const diff = (now.getTime() - date.getTime()) / 1000;
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export default function AskAI() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<any[]>([]);
  const [selectedMode, setSelectedMode] = useState("summary");
  const [isTyping, setIsTyping] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<{ [key: string]: string }>({});
  const [showThanks, setShowThanks] = useState(false);
  const flatListRef = useRef<FlatList>(null);
  const intervalsRef = useRef<Set<ReturnType<typeof setInterval>>>(new Set());
  const typewriterTargetsRef = useRef<Map<string, string>>(new Map());
  const isMountedRef = useRef(true);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { prompt } = useLocalSearchParams();

  const clearTypewriterIntervals = useCallback((flushTargets = false) => {
    intervalsRef.current.forEach((interval) => clearInterval(interval));
    intervalsRef.current.clear();

    if (flushTargets && typewriterTargetsRef.current.size > 0 && isMountedRef.current) {
      const pending = new Map(typewriterTargetsRef.current);
      typewriterTargetsRef.current.clear();
      setMessages((prev) =>
        prev.map((msg) => (pending.has(msg.id) ? { ...msg, content: pending.get(msg.id) } : msg))
      );
    } else {
      typewriterTargetsRef.current.clear();
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearTypewriterIntervals(false);
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
        feedbackTimeoutRef.current = null;
      }
    };
  }, [clearTypewriterIntervals]);

  useEffect(() => {
    clearTypewriterIntervals(true);
  }, [selectedMode, clearTypewriterIntervals]);

  const startTypewriter = useCallback((messageId: string, fullText: string) => {
    const safeText = typeof fullText === "string" ? fullText : String(fullText ?? "");
    let index = 0;
    typewriterTargetsRef.current.set(messageId, safeText);

    const interval = setInterval(() => {
      if (!isMountedRef.current) {
        clearInterval(interval);
        intervalsRef.current.delete(interval);
        typewriterTargetsRef.current.delete(messageId);
        return;
      }

      if (index < safeText.length) {
        index++;
        const slice = safeText.slice(0, index);
        setMessages((prev) =>
          prev.map((msg) => (msg.id === messageId ? { ...msg, content: slice } : msg))
        );
      } else {
        clearInterval(interval);
        intervalsRef.current.delete(interval);
        typewriterTargetsRef.current.delete(messageId);
      }
    }, 15);

    intervalsRef.current.add(interval);
  }, []);

  const handleFeedback = useCallback(async (messageId: string, type: string) => {
    try {
      const user = auth.currentUser;
      if (!user) return;

      if (feedbackMap[messageId]) return;

      await addDoc(collection(db, "users", user.uid, "feedback"), {
        messageId,
        type,
        createdAt: serverTimestamp(),
      });

      if (!isMountedRef.current) return;
      setFeedbackMap((prev) => ({
        ...prev,
        [messageId]: type,
      }));
      setShowThanks(true);

      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
      }
      feedbackTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setShowThanks(false);
        }
      }, 2000);
    } catch (error) {
      console.log("❌ Feedback error:", error);
    }
  }, [feedbackMap]);

  const sendMessage = useCallback(async (rawText: string, clearInput = false) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const user = auth.currentUser;
    if (!user) return;

    const userMessage = {
      id: createMessageId("user"),
      role: "user" as const,
      content: trimmed,
      mode: selectedMode,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (clearInput) setQuestion("");
    setLoading(true);
    setIsTyping(true);

    try {
      await addDoc(collection(db, "users", user.uid, "messages"), {
        ...userMessage,
        createdAt: serverTimestamp(),
      });

      const apiMessages = messages.filter(
        (m) => !m.isError && (!m.mode || m.mode === selectedMode)
      );
      const structuredResult = await fetchAskAIV2([...apiMessages, userMessage], selectedMode);
      const fullText = structuredResult.content;

      const aiMessage = {
        ...structuredResult,
        content: "", // reset for typewriter
      };

      if (isMountedRef.current) {
        setMessages((prev) => [...prev, aiMessage]);
        startTypewriter(aiMessage.id, fullText);
      }

      await addDoc(collection(db, "users", user.uid, "messages"), {
        ...structuredResult,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      console.log("AskAI V2 error:", error);
      const errorMsg = {
        id: createMessageId("error"),
        role: "assistant" as const,
        isError: true,
        retryPrompt: trimmed,
        content: getAskAIErrorMessage(error),
        mode: selectedMode,
      };
      if (isMountedRef.current) {
        setMessages((prev) => [...prev, errorMsg]);
      }
    } finally {
      if (isMountedRef.current) {
        setIsTyping(false);
        setLoading(false);
      }
    }
  }, [messages, selectedMode, startTypewriter]);

  const handleRetryErrorMessage = useCallback(
    (errorMessageId: string, retryPrompt: string) => {
      setMessages((prev) => prev.filter((msg) => msg.id !== errorMessageId));
      void sendMessage(retryPrompt, false);
    },
    [sendMessage]
  );

  const askAI = useCallback(() => {
    void sendMessage(question, true);
  }, [question, sendMessage]);

  const loadMessages = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      const q = query(collection(db, "users", user.uid, "messages"), orderBy("createdAt", "asc"));
      const snapshot = await getDocs(q);
      const loaded = snapshot.docs.map((doc: any) => ({
        ...doc.data(),
        id: doc.id,
      }));
      if (isMountedRef.current) {
        setLoadError(null);
        setMessages(loaded);
      }
    } catch (error) {
      console.log("Failed to load AskAI messages:", error);
      if (isMountedRef.current) {
        setLoadError("Unable to load your conversation history. Please try again.");
      }
    }
  }, []);

  const handleRetryLoadMessages = useCallback(() => {
    setLoadError(null);
    void loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    let active = true;
    const fetchInitialMessages = async () => {
      try {
        const q = query(collection(db, "users", user.uid, "messages"), orderBy("createdAt", "asc"));
        const snapshot = await getDocs(q);
        const loaded = snapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        if (active && isMountedRef.current) {
          setLoadError(null);
          setMessages(loaded);
        }
      } catch (error) {
        console.log("Failed to load AskAI messages:", error);
        if (active && isMountedRef.current) {
          setLoadError("Unable to load your conversation history. Please try again.");
        }
      }
    };

    void fetchInitialMessages();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const scrollTimer = setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
    return () => clearTimeout(scrollTimer);
  }, [messages]);

  const processedPrompt = useRef("");
  useEffect(() => {
    if (prompt && typeof prompt === "string" && prompt !== processedPrompt.current) {
      processedPrompt.current = prompt;
      const promptTimer = setTimeout(() => {
        setQuestion(prompt);
        void sendMessage(prompt, false);
      }, 300);
      return () => clearTimeout(promptTimer);
    }
  }, [prompt, sendMessage]);

  const filteredMessages = messages.filter(m => !m.mode || m.mode === selectedMode);

  const renderMessage = useCallback(
    ({ item, index }: any) => {
      const isSameSender = filteredMessages[index - 1]?.role === item.role;

      if (item.isError) {
        return (
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            className="mb-2 mt-3 w-[95%] self-start rounded-2xl border border-accent-urgent/50 bg-accent-urgent/15 p-4"
          >
            <View className="flex-row items-center gap-2 mb-1.5">
              <Ionicons name="alert-circle" size={18} color="#F87171" accessibilityElementsHidden />
              <Text className="text-accent-urgent text-[12px] font-bold uppercase tracking-wider font-sans">
                Response Error
              </Text>
            </View>
            <Text className="text-text-primary text-[14px] leading-[21px] font-sans">
              {item.content}
            </Text>
            {item.retryPrompt ? (
              <TouchableOpacity
                onPress={() => handleRetryErrorMessage(item.id, item.retryPrompt)}
                accessibilityRole="button"
                accessibilityLabel="Retry last question"
                className="mt-3 self-start flex-row items-center gap-1.5 rounded-full border border-accent-urgent/60 bg-black/20 px-4 py-1.5"
              >
                <Ionicons name="refresh" size={14} color="#FCA5A5" accessibilityElementsHidden />
                <Text className="text-[12px] font-bold text-text-primary font-sans">Retry</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        );
      }

      if (item.apiVersion === "v2") {
        return (
          <ChatBubbleV2
            item={item}
            isSameSender={isSameSender}
            feedbackMap={feedbackMap}
            handleFeedback={handleFeedback}
            formatTime={formatTime}
          />
        );
      }

      return (
        <ChatBubble
          item={item}
          isSameSender={isSameSender}
          feedbackMap={feedbackMap}
          handleFeedback={handleFeedback}
          formatTime={formatTime}
        />
      );
    },
    [filteredMessages, feedbackMap, handleFeedback, handleRetryErrorMessage]
  );

  const loadingText = selectedMode === "summary" 
    ? "Generating quick revision summary..." 
    : selectedMode === "fullAnswer" 
    ? "Generating detailed exam answer..." 
    : "Generating nursing quiz...";

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-surface dark:bg-slate-900"
      behavior={Platform.OS === "ios" ? "padding" : "padding"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 60 : 25}
    >
      <View className="flex-1">
        <AskAIHeader selectedMode={selectedMode} setSelectedMode={setSelectedMode} />

        {loadError && (
          <View
            accessibilityRole="alert"
            className="mx-3 mt-36 mb-2 flex-row items-center justify-between rounded-xl border border-accent-urgent/50 bg-accent-urgent/15 px-3 py-2.5"
          >
            <View className="flex-row items-center gap-2 flex-1 pr-2">
              <Ionicons name="alert-circle" size={18} color="#F87171" accessibilityElementsHidden />
              <Text className="text-text-primary text-[12px] font-sans flex-1">{loadError}</Text>
            </View>
            <TouchableOpacity
              onPress={handleRetryLoadMessages}
              accessibilityRole="button"
              accessibilityLabel="Retry loading conversation history"
              className="rounded-full border border-accent-urgent/60 bg-black/20 px-3 py-1"
            >
              <Text className="text-[12px] font-bold text-text-primary font-sans">Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        <FlatList
          ref={flatListRef}
          data={filteredMessages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            padding: 12,
            paddingTop: loadError ? 12 : 140,
            paddingBottom: 40,
          }}
          renderItem={renderMessage}
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={10}
          removeClippedSubviews={Platform.OS === 'android'}
          keyboardShouldPersistTaps="handled"
        />

        <TypingIndicator isTyping={isTyping} text={loadingText} />

        {showThanks && (
          <View className="absolute bottom-24 self-center bg-surface dark:bg-slate-800 py-2.5 px-5 rounded-full border border-border-subtle shadow-sm z-50">
            <Text className="text-navy dark:text-white text-[13px] font-bold font-sans">Thanks for your feedback 🙌</Text>
          </View>
        )}

        <ChatInput question={question} setQuestion={setQuestion} onSend={askAI} loading={loading} />
      </View>
    </KeyboardAvoidingView>
  );
}