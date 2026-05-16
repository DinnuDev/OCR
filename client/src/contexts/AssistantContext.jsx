import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";
import { openAssistant, closeAssistant, toggleAssistant } from "../store/assistantSlice";
import { streamChat } from "../services/assistantService";

const AssistantContext = createContext(null);

// Quick demo replies for Phase 1 stub mode (no backend yet)
const STUB_REPLIES = [
  "I'm your OCR Engine assistant. I can help you navigate the app, analyse documents, manage workflows, and more. Try asking me about your documents!",
  "I can see you're exploring the application. What would you like to know?",
  "I can help with document processing, extraction accuracy, workflow configuration, and more. What can I help you with?",
  "Great question! Once the backend is connected, I'll be able to give you a detailed answer with live data.",
];
let stubIndex = 0;

export function AssistantProvider({ children }) {
  const dispatch = useDispatch();
  const { isOpen } = useSelector((s) => s.assistant);
  const { token, user } = useAuth();
  const location = useLocation();

  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      content:
        "👋 Hi! I'm **Amy**, your OCR Engine AI assistant.\n\nI can help you:\n- Navigate and understand your documents\n- Analyse extraction accuracy\n- Manage workflows and schemas\n- Answer questions about the system\n\nWhat would you like to do?",
      timestamp: new Date(),
      pinned: false,
    },
  ]);
  const [isTyping, setIsTyping] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const currentContext = {
    current_page: location.pathname,
    current_doc_id: null,
    recent_actions: [],
  };

  const open = useCallback(() => dispatch(openAssistant()), [dispatch]);
  const close = useCallback(() => {
    if (abortRef.current) abortRef.current.abort();
    dispatch(closeAssistant());
  }, [dispatch]);
  const toggle = useCallback(() => dispatch(toggleAssistant()), [dispatch]);

  const clearHistory = useCallback(() => {
    setMessages([
      {
        id: "welcome-new",
        role: "assistant",
        content: "Conversation cleared. How can I help you, I'm Amy 😊",
        timestamp: new Date(),
        pinned: false,
      },
    ]);
  }, []);

  const pinMessage = useCallback((id) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m))
    );
  }, []);

  const reactMessage = useCallback((id, reaction) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, reaction: m.reaction === reaction ? null : reaction } : m
      )
    );
  }, []);

  const send = useCallback(
    async (text) => {
      if (!text.trim() || isTyping) return;
      setError(null);

      // Handle slash commands client-side
      if (text.startsWith("/")) {
        handleSlashCommand(text.trim().toLowerCase());
        return;
      }

      const userMsg = {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
        timestamp: new Date(),
        pinned: false,
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsTyping(true);

      const assistantId = crypto.randomUUID();
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: "assistant", content: "", timestamp: new Date(), pinned: false, streaming: true },
      ]);

      try {
        if (token) {
          // Real SSE streaming
          abortRef.current = new AbortController();
          const history = messages.slice(-10).map((m) => ({
            role: m.role,
            content: m.content,
          }));

          let accumulated = "";
          for await (const event of streamChat(
            text,
            currentContext,
            history,
            token,
            abortRef.current.signal
          )) {
            if (event.type === "text") {
              accumulated += event.delta;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: accumulated }
                    : m
                )
              );
            } else if (event.type === "tool_result") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, toolResults: [...(m.toolResults || []), event] }
                    : m
                )
              );
            } else if (event.type === "done") {
              break;
            } else if (event.type === "error") {
              throw new Error(event.message);
            }
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, streaming: false } : m
            )
          );
        } else {
          // Phase 1 stub mode
          await new Promise((r) => setTimeout(r, 900));
          const reply = STUB_REPLIES[stubIndex % STUB_REPLIES.length];
          stubIndex++;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: reply, streaming: false }
                : m
            )
          );
        }
      } catch (err) {
        if (err.name === "AbortError") return;
        setError(err.message || "Something went wrong.");
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      } finally {
        setIsTyping(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, isTyping, messages, location.pathname]
  );

  function handleSlashCommand(cmd) {
    const responses = {
      "/clear": () => clearHistory(),
      "/help": () =>
        addAssistantMessage(
          "**Available commands:**\n\n" +
            "- `/clear` — Clear conversation\n" +
            "- `/help` — Show this help\n" +
            "- `/status` — System status\n" +
            "- `/docs` — Go to Documents\n" +
            "- `/upload` — Go to Upload\n" +
            "- `/schemas` — Go to Schema Builder\n" +
            "- `/workflows` — Go to Workflows\n" +
            "- `/accuracy` — Go to Accuracy Dashboard\n" +
            "- `/admin` — Go to Admin Panel"
        ),
    };
    if (responses[cmd]) {
      responses[cmd]();
    } else {
      // Treat other slash commands as navigation hints
      send(cmd.slice(1) + " page");
    }
  }

  function addAssistantMessage(content) {
    setMessages((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content,
        timestamp: new Date(),
        pinned: false,
      },
    ]);
  }

  // Keyboard shortcut: Ctrl+/ to toggle panel
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        toggle();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [toggle]);

  return (
    <AssistantContext.Provider
      value={{
        isOpen,
        messages,
        isTyping,
        error,
        send,
        open,
        close,
        toggle,
        clearHistory,
        pinMessage,
        reactMessage,
      }}
    >
      {children}
    </AssistantContext.Provider>
  );
}

export const useAssistant = () => {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error("useAssistant must be used inside AssistantProvider");
  return ctx;
};
