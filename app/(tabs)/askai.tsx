import axios from "axios";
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
import { FlatList, KeyboardAvoidingView, Platform, Text, View } from "react-native";
import { auth, db } from "../../firebase";

import AskAIHeader from "../../components/AskAI/AskAIHeader";
import ChatBubble from "../../components/AskAI/ChatBubble";
import ChatBubbleV2 from "../../components/AskAI/ChatBubbleV2";
import ChatInput from "../../components/AskAI/ChatInput";
import TypingIndicator from "../../components/AskAI/TypingIndicator";
import { searchPyq } from "../../data/pyq/repository";
import { fetchAskAIV2 } from "../../utils/api/askaiV2";
import { getApiUrl } from "../../utils/config";

// CONTROLLED INTEGRATION FLAG: 
// Set to true to test V2 locally. If V2 fails, it falls back to legacy /ask.
const ENABLE_V2_ROUTING = true;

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
  const [feedbackMap, setFeedbackMap] = useState<{ [key: string]: string }>({});
  const [showThanks, setShowThanks] = useState(false);
  const flatListRef = useRef<FlatList>(null);
  const intervalsRef = useRef<Set<ReturnType<typeof setInterval>>>(new Set());
  const isMountedRef = useRef(true);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { prompt } = useLocalSearchParams();

  useEffect(() => {
    isMountedRef.current = true;
    const intervals = intervalsRef.current;
    return () => {
      isMountedRef.current = false;
      intervals.forEach((interval) => clearInterval(interval));
      intervals.clear();
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
        feedbackTimeoutRef.current = null;
      }
    };
  }, []);

  const startTypewriter = useCallback((messageId: string, fullText: string) => {
    const safeText = typeof fullText === "string" ? fullText : String(fullText ?? "");
    let index = 0;

    const interval = setInterval(() => {
      if (!isMountedRef.current) {
        clearInterval(interval);
        intervalsRef.current.delete(interval);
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
      }
    }, 15);

    intervalsRef.current.add(interval);
  }, []);

  const buildRetrievalContext = async (userQuery: string): Promise<string> => {
    const hits = await searchPyq(userQuery);
    const top = hits.slice(0, 5);
    if (top.length === 0) return "";
    const lines = top.map((h, i) => `${i + 1}. [${h.subject} > ${h.subCategory} > ${h.topic}] ${h.question}`);
    return `\nUse these PYQ references if relevant:\n${lines.join("\n")}`;
  };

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
      id: Date.now().toString(),
      role: "user",
      content: trimmed,
      mode: selectedMode,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (clearInput) setQuestion("");
    setLoading(true);
    setIsTyping(true);

    await addDoc(collection(db, "users", user.uid, "messages"), {
      ...userMessage,
      createdAt: serverTimestamp(),
    });

    try {
      const retrieval = await buildRetrievalContext(trimmed);
      const enrichedMessage = { ...userMessage, content: `${trimmed}\n${retrieval}` };
      const token = await user.getIdToken();
      if (!token) throw new Error("Auth token missing");

      let v2Success = false;

      if (ENABLE_V2_ROUTING) {
        try {
          const apiMessages = messages.filter((m) => m.mode === selectedMode);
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

          v2Success = true;
        } catch (v2Error) {
          console.log("AskAI V2 failed, falling back to legacy /ask:", v2Error);
        }
      }

      if (!v2Success) {
        // LEGACY PATH (Fallback or default)
        const response = await axios.post(getApiUrl("/ask"), {
          messages: [...messages, enrichedMessage],
          mode: selectedMode,
        }, { headers: { Authorization: `Bearer ${token}` } });

        const fullText = typeof response.data.answer === "string" ? response.data.answer : String(response.data.answer ?? "");

        const aiMessage = {
          id: Date.now().toString() + "-ai",
          role: "assistant",
          content: "",
          mode: selectedMode,
        };

        if (isMountedRef.current) {
          setMessages((prev) => [...prev, aiMessage]);
          startTypewriter(aiMessage.id, fullText);
        }

        await addDoc(collection(db, "users", user.uid, "messages"), {
          ...aiMessage,
          content: fullText,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      console.log("AskAI error:", error);
      const errorMsg = {
        id: Date.now().toString() + "-error",
        role: "assistant",
        content: "Our AI service is currently taking a quick nap or experiencing high demand. Please try asking again in a moment!",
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

  const askAI = useCallback(() => {
    void sendMessage(question, true);
  }, [question, sendMessage]);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    let active = true;
    const loadMessages = async () => {
      const q = query(collection(db, "users", user.uid, "messages"), orderBy("createdAt", "asc"));
      const snapshot = await getDocs(q);
      const loaded = snapshot.docs.map((doc: any) => ({
        id: doc.id,
        ...doc.data(),
      }));
      if (active) {
        setMessages(loaded);
      }
    };

    loadMessages();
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
    [filteredMessages, feedbackMap, handleFeedback]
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

        <FlatList
          ref={flatListRef}
          data={filteredMessages}
          keyExtractor={(item, index) => item.id || index.toString()}
          contentContainerStyle={{ padding: 12, paddingTop: 140, paddingBottom: 40 }}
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