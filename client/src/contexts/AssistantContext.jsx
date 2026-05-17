import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";
import { openAssistant, closeAssistant, toggleAssistant } from "../store/assistantSlice";
import { streamChat } from "../services/assistantService";
import {
  getDocuments,
  getDocumentStats,
  getWorkflows,
  reprocessOCR,
} from "../services/documentService";
import { getAccuracyDashboard } from "../services/accuracyService";
import { listUsers } from "../services/adminService";

const AssistantContext = createContext(null);

// Quick demo replies for Phase 1 stub mode (no backend yet)
const STUB_REPLIES = [
  "I'm your OCR Engine assistant. I can help you navigate the app, analyse documents, manage workflows, and more. Try asking me about your documents!",
  "I can see you're exploring the application. What would you like to know?",
  "I can help with document processing, extraction accuracy, workflow configuration, and more. What can I help you with?",
  "Great question! Once the backend is connected, I'll be able to give you a detailed answer with live data.",
];
let stubIndex = 0;

// Navigation intent patterns — caught before the LLM so we can route directly
const NAV_TRIGGER = /\b(go to|take me to|navigate to|switch to|bring me to|head to)\b/i;
const NAV_INTENTS = [
  { patterns: [/\b(dashboard|home|main\s*page)\b/i], route: "/" },
  { patterns: [/\bdocuments?\b/i],                   route: "/documents" },
  { patterns: [/\bupload\b/i],                       route: "/upload" },
  { patterns: [/\bschemas?\b/i],                     route: "/schemas" },
  { patterns: [/\bworkflows?\b/i],                   route: "/workflows" },
  { patterns: [/\baccuracy\b/i],                     route: "/accuracy" },
  { patterns: [/\btraining\b/i],                     route: "/training" },
  { patterns: [/\badmin\b/i],                        route: "/admin" },
];

// ---------------------------------------------------------------------------
// Document intent handler — runs before the LLM call for known patterns
// Returns { content, toolResults } or null if not a doc intent
// ---------------------------------------------------------------------------
async function handleDocumentIntent(text) {
  const t = text.toLowerCase();

  // ── Document statistics ────────────────────────────────────────────
  if (
    /\b(doc(ument)?\s+stats?|how many docs?|document count|total docs?)\b/i.test(t) ||
    (t.includes("document") && /\bstat(istic)?s?\b/.test(t))
  ) {
    const stats = await getDocumentStats();
    return {
      content:
        `Here are your **document statistics**:\n\n` +
        `- 📄 Total: **${stats.total}**\n` +
        `- ✅ Completed: **${stats.processed ?? stats.completed ?? 0}**\n` +
        `- ⏳ Processing / pending: **${stats.processing ?? stats.pending ?? 0}**\n` +
        `- ❌ Failed: **${stats.failed ?? 0}**`,
      toolResults: [],
    };
  }

  // ── Failed documents ───────────────────────────────────────────────
  if (/\bfailed\b.*\bdocs?\b|\bdocs?\b.*\bfailed\b|\bfailed documents?\b|\bshow failed\b/i.test(t)) {
    const docs = await getDocuments();
    const failed = docs.filter((d) => d.status === "failed");
    if (failed.length === 0) {
      return { content: "✅ Great news — there are **no failed documents** right now!", toolResults: [] };
    }
    const list = failed
      .slice(0, 10)
      .map((d) => `- **${d.name}** (\`${d.id?.slice(0, 8)}\`) — ${d.error || "unknown error"}`)
      .join("\n");
    const more = failed.length > 10 ? `\n\n_…and ${failed.length - 10} more. Visit [Documents](/documents) to see all._` : "";
    return {
      content:
        `Found **${failed.length}** failed document${failed.length > 1 ? "s" : ""}:\n\n${list}${more}\n\n` +
        `You can reprocess them by saying **"Reprocess all failed"** or visit the [Documents page](/documents).`,
      toolResults: [],
    };
  }

  // ── List all documents ─────────────────────────────────────────────
  if (
    /\b(list|show|get|display)\b.*\bdocs?\b|\bdocs?\b.*\b(list|all|show)\b|\ball documents?\b/i.test(t)
  ) {
    const docs = await getDocuments();
    if (docs.length === 0) {
      return { content: "No documents found. [Upload one now](/upload) to get started.", toolResults: [] };
    }
    const byStatus = { completed: 0, failed: 0, processing: 0, pending: 0, other: 0 };
    docs.forEach((d) => {
      const s = d.status || "other";
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    });
    const recent = docs
      .slice(0, 5)
      .map((d) => {
        const icon = d.status === "completed" ? "✅" : d.status === "failed" ? "❌" : "⏳";
        return `- ${icon} **${d.name}** — ${d.status}`;
      })
      .join("\n");
    return {
      content:
        `**${docs.length} documents** in the system:\n\n` +
        `| Status | Count |\n|--------|-------|\n` +
        `| ✅ Completed | ${byStatus.completed} |\n` +
        `| ❌ Failed | ${byStatus.failed} |\n` +
        `| ⏳ In progress | ${(byStatus.processing ?? 0) + (byStatus.pending ?? 0)} |\n\n` +
        `**5 most recent:**\n${recent}\n\n` +
        `View all on the [Documents page](/documents).`,
      toolResults: [],
    };
  }

  // ── Reprocess failed ───────────────────────────────────────────────
  if (/\breprocess\b.*\bfailed\b|\bretry\b.*\bfailed\b|\bfailed\b.*\breprocess\b/i.test(t)) {
    const docs = await getDocuments();
    const failed = docs.filter((d) => d.status === "failed");
    if (failed.length === 0) {
      return { content: "✅ No failed documents to reprocess.", toolResults: [] };
    }
    // Fire off reprocess for each (best-effort, no await for all)
    const results = await Promise.allSettled(failed.map((d) => reprocessOCR(d.id)));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const bad = results.filter((r) => r.status === "rejected").length;
    return {
      content:
        `Reprocess triggered for **${failed.length}** failed document${failed.length > 1 ? "s" : ""}.\n\n` +
        `- ✅ Queued: **${ok}**\n` +
        (bad > 0 ? `- ❌ Errors: **${bad}** (may already be processing)\n\n` : "\n") +
        `Check progress on the [Documents page](/documents).`,
      toolResults: [],
    };
  }

  return null; // no quick intent matched
}

// ---------------------------------------------------------------------------
// Workflow intent handler — handles workflow-related queries client-side
// Returns { content, toolResults } or null if not a workflow intent
// ---------------------------------------------------------------------------
async function handleWorkflowIntent(text) {
  const t = text.toLowerCase();
  const isWorkflowQuery =
    /\bworkflow(s)?\b/i.test(t) &&
    /\b(show|list|get|display|what|how many|find|search|freddie|freddie mac|fannie|loan|invoice|contract)\b/i.test(t);

  if (!isWorkflowQuery) return null;

  try {
    const workflows = await getWorkflows();
    const all = Array.isArray(workflows)
      ? workflows
      : (workflows?.items ?? workflows?.workflows ?? []);

    if (all.length === 0) {
      return {
        content: "No workflows found. You can create one on the [Workflow Builder](/workflows) page.",
        toolResults: [],
      };
    }

    // If query mentions a specific name, try to find it
    const nameMatch = text.match(/(?:show me|find|search for|get)\s+(?:the\s+)?(.+?)\s+workflow/i);
    if (nameMatch) {
      const query = nameMatch[1].toLowerCase().trim();
      const matched = all.filter(
        (w) =>
          (w.name ?? "").toLowerCase().includes(query) ||
          (w.description ?? "").toLowerCase().includes(query) ||
          (w.document_type ?? "").toLowerCase().includes(query)
      );
      if (matched.length === 0) {
        const names = all.slice(0, 8).map((w) => `- **${w.name}**`).join("\n");
        return {
          content:
            `No workflow matching **"${nameMatch[1]}"** found.\n\n` +
            `Available workflows:\n${names}\n\n` +
            `[View all workflows →](/workflows)`,
          toolResults: [],
        };
      }
      const rows = matched
        .slice(0, 5)
        .map((w) => {
          const status = w.is_active !== false ? "✅ Active" : "⛔ Inactive";
          const docType = w.document_type ? ` · \`${w.document_type}\`` : "";
          const desc = w.description ? `\n  _${w.description}_` : "";
          return `- **${w.name}** — ${status}${docType}${desc}`;
        })
        .join("\n");
      return {
        content:
          `Found **${matched.length}** matching workflow${matched.length > 1 ? "s" : ""}:\n\n${rows}\n\n` +
          `[Open Workflow Builder →](/workflows)`,
        toolResults: [],
      };
    }

    // General listing
    const rows = all
      .slice(0, 10)
      .map((w) => {
        const status = w.is_active !== false ? "✅" : "⛔";
        const docType = w.document_type ? ` · \`${w.document_type}\`` : "";
        return `- ${status} **${w.name}**${docType}`;
      })
      .join("\n");
    const more = all.length > 10 ? `\n\n_…and ${all.length - 10} more._` : "";
    return {
      content:
        `**${all.length} workflow${all.length > 1 ? "s" : ""}** configured:\n\n${rows}${more}\n\n` +
        `[Manage workflows →](/workflows)`,
      toolResults: [],
    };
  } catch {
    return {
      content: "Could not load workflows. Visit the [Workflow Builder](/workflows) directly.",
      toolResults: [],
    };
  }
}

// Keyed action table — used by executeAction() in the context
handleDocumentIntent._actions = {
  async doc_stats() {
    const stats = await getDocumentStats();
    return {
      content:
        `Here are your **document statistics**:\n\n` +
        `- 📄 Total: **${stats.total}**\n` +
        `- ✅ Completed: **${stats.processed ?? stats.completed ?? 0}**\n` +
        `- ⏳ Processing / pending: **${stats.processing ?? stats.pending ?? 0}**\n` +
        `- ❌ Failed: **${stats.failed ?? 0}**`,
      toolResults: [],
    };
  },
  async failed_docs() {
    const docs = await getDocuments();
    const failed = docs.filter((d) => d.status === "failed");
    if (failed.length === 0) {
      return { content: "✅ Great news — there are **no failed documents** right now!", toolResults: [] };
    }
    const list = failed
      .slice(0, 10)
      .map((d) => `- **${d.name}** — ${d.error || "unknown error"} · [↗ View](/viewer/${d.id})`)
      .join("\n");
    const more =
      failed.length > 10
        ? `\n\n_…and ${failed.length - 10} more. Visit [Documents](/documents) to see all._`
        : "";
    return {
      content:
        `Found **${failed.length}** failed document${failed.length > 1 ? "s" : ""}:\n\n${list}${more}\n\n` +
        `Say **"Reprocess all failed"** or visit the [Documents page](/documents).`,
      toolResults: [],
    };
  },
  async list_docs() {
    const docs = await getDocuments();
    if (docs.length === 0) {
      return { content: "No documents found. [Upload one now](/upload) to get started.", toolResults: [], docList: [] };
    }
    const byStatus = { completed: 0, failed: 0, processing: 0, pending: 0 };
    docs.forEach((d) => {
      const s = d.status || "other";
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    });
    return {
      content:
        `**${docs.length} documents** in the system:\n\n` +
        `| Status | Count |\n|--------|-------|\n` +
        `| ✅ Completed | ${byStatus.completed} |\n` +
        `| ❌ Failed | ${byStatus.failed} |\n` +
        `| ⏳ In progress | ${(byStatus.processing ?? 0) + (byStatus.pending ?? 0)} |`,
      toolResults: [],
      docList: docs.slice(0, 10),
      docListTotal: docs.length,
    };
  },
  async reprocess_failed() {
    const docs = await getDocuments();
    const failed = docs.filter((d) => d.status === "failed");
    if (failed.length === 0) {
      return { content: "✅ No failed documents to reprocess.", toolResults: [] };
    }
    const results = await Promise.allSettled(failed.map((d) => reprocessOCR(d.id)));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const bad = results.filter((r) => r.status === "rejected").length;
    return {
      content:
        `Reprocess triggered for **${failed.length}** failed document${failed.length > 1 ? "s" : ""}.\n\n` +
        `- ✅ Queued: **${ok}**\n` +
        (bad > 0 ? `- ❌ Errors: **${bad}** (may already be processing)\n\n` : "\n") +
        `Check progress on the [Documents page](/documents).`,
      toolResults: [],
    };
  },
  async failed_docs() {
    const docs = await getDocuments();
    const failed = docs.filter((d) => d.status === "failed");
    if (failed.length === 0) {
      return { content: "✅ Great news — there are **no failed documents** right now!", toolResults: [], docList: [] };
    }
    return {
      content: `Found **${failed.length}** failed document${failed.length > 1 ? "s" : ""}. You can reprocess them below or say **"Reprocess all failed"**.`,
      toolResults: [],
      docList: failed.slice(0, 10),
      docListTotal: failed.length,
    };
  },
  async accuracy_stats() {
    try {
      const data = await getAccuracyDashboard();
      const overall = data?.overall_accuracy ?? data?.overall ?? null;
      const fields = data?.field_performance ?? data?.fields ?? [];
      const topFields = fields
        .sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0))
        .slice(0, 5)
        .map((f) => `- **${f.field_name ?? f.field}**: ${((f.accuracy ?? 0) * 100).toFixed(1)}%`)
        .join("\n");
      return {
        content:
          `**Accuracy Dashboard**\n\n` +
          (overall !== null ? `- 🎯 Overall: **${(overall * 100).toFixed(1)}%**\n\n` : "") +
          (topFields ? `**Top performing fields:**\n${topFields}\n\n` : "") +
          `View full report on the [Accuracy Dashboard](/accuracy).`,
        toolResults: [],
      };
    } catch {
      return {
        content: "Could not load accuracy data. Visit the [Accuracy Dashboard](/accuracy) directly.",
        toolResults: [],
      };
    }
  },
  async system_status() {
    try {
      const [docs, stats] = await Promise.all([getDocuments(), getDocumentStats()]);
      return {
        content:
          `**System Status** 🟢 Operational\n\n` +
          `- 📄 Total documents: **${stats.total ?? docs.length}**\n` +
          `- ✅ Completed: **${stats.processed ?? stats.completed ?? 0}**\n` +
          `- ⏳ In progress: **${(stats.processing ?? 0) + (stats.pending ?? 0)}**\n` +
          `- ❌ Failed: **${stats.failed ?? 0}**\n\n` +
          `_Last checked: ${new Date().toLocaleTimeString()}_`,
        toolResults: [],
      };
    } catch {
      return { content: "⚠️ Could not reach the server. Check your connection.", toolResults: [] };
    }
  },
  async list_users() {
    try {
      const users = await listUsers(sessionStorage.getItem("auth_token") || "");
      if (!Array.isArray(users) || users.length === 0) {
        return { content: "No users found or you don't have admin access.", toolResults: [] };
      }
      const rows = users
        .slice(0, 15)
        .map((u) => `| **${u.username ?? u.email}** | ${u.role ?? "user"} | ${u.is_active !== false ? "✅ Active" : "⛔ Inactive"} |`)
        .join("\n");
      return {
        content:
          `**${users.length} user${users.length > 1 ? "s" : ""}** registered:\n\n` +
          `| Name | Role | Status |\n|------|------|--------|\n` +
          rows +
          (users.length > 15 ? `\n\n_…and ${users.length - 15} more. Visit the [Admin panel](/admin)._` : "\n\nManage users on the [Admin panel](/admin)."),
        toolResults: [],
      };
    } catch {
      return { content: "⚠️ Could not load users. You may need admin permissions. Visit the [Admin panel](/admin).", toolResults: [] };
    }
  },
};


export function AssistantProvider({ children }) {
  const dispatch = useDispatch();
  const { isOpen } = useSelector((s) => s.assistant);
  const { token, user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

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

      // Navigation intent — "take me to X" / "go to X" / etc.
      if (NAV_TRIGGER.test(text)) {
        for (const intent of NAV_INTENTS) {
          if (intent.patterns.some((p) => p.test(text))) {
            navigate(intent.route);
            if (abortRef.current) abortRef.current.abort();
            dispatch(closeAssistant());
            return;
          }
        }
      }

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
        // ── Local intent resolution (works with or without backend) ──
        const localResult =
          (await handleDocumentIntent(text)) ??
          (await handleWorkflowIntent(text));

        if (localResult) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: localResult.content,
                    toolResults: localResult.toolResults || [],
                    docList: localResult.docList ?? null,
                    docListTotal: localResult.docListTotal ?? null,
                    streaming: false,
                  }
                : m
            )
          );
          return;
        }

        if (token) {
          // Real SSE streaming
          abortRef.current = new AbortController();
          const history = messages.slice(-10).map((m) => ({
            role: m.role,
            content: m.content,
          }));

          let accumulated = "";
          let sseOk = false;
          try {
            for await (const event of streamChat(
              text,
              currentContext,
              history,
              token,
              abortRef.current.signal
            )) {
              sseOk = true;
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
          } catch (sseErr) {
            if (sseErr.name === "AbortError") return;
            // Backend endpoint not available — fall back to a helpful stub
            const isUnavailable =
              sseErr.message?.includes("404") ||
              sseErr.message?.includes("Failed to fetch") ||
              sseErr.message?.includes("NetworkError") ||
              (!sseOk && sseErr.message?.includes("Assistant error"));
            if (isUnavailable) {
              const fallback =
                "I'm not fully connected to the backend yet. I can still help with document stats, failed documents, workflows, and more — try asking about those, or use the quick action buttons below!";
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: fallback, streaming: false } : m
                )
              );
            } else {
              throw sseErr;
            }
          }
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
        const msg = err.message?.includes("Assistant error:")
          ? "The assistant service is unavailable. Try the quick action buttons below, or check your connection."
          : (err.message || "Something went wrong.");
        setError(msg);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      } finally {
        setIsTyping(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, isTyping, messages, location.pathname]
  );

  function handleSlashCommand(cmd) {
    // Commands that navigate directly
    const navCmds = {
      "/docs":      "/documents",
      "/upload":    "/upload",
      "/schemas":   "/schemas",
      "/workflows": "/workflows",
      "/accuracy":  "/accuracy",
      "/admin":     "/admin",
      "/training":  "/training",
    };
    if (navCmds[cmd]) {
      navigate(navCmds[cmd]);
      if (abortRef.current) abortRef.current.abort();
      dispatch(closeAssistant());
      return;
    }

    const responses = {
      "/clear": () => clearHistory(),
      "/help": () =>
        addAssistantMessage(
          "**Available commands:**\n\n" +
          "**Navigation:** `/docs` `/upload` `/schemas` `/workflows` `/accuracy` `/training` `/admin`\n\n" +
          "**Actions:** `/stats` · `/status` · `/failed` · `/reprocess` · `/users` · `/me`\n\n" +
          "**Utility:** `/clear` · `/help` · `/logout`"
        ),
      "/status": () => executeAction("system_status"),
      "/stats":  () => executeAction("doc_stats"),
      "/failed": () => executeAction("failed_docs"),
      "/reprocess": () => executeAction("reprocess_failed"),
      "/me": () =>
        addAssistantMessage(
          user
            ? `**Your profile:**\n\n` +
              `- 👤 Username: **${user.username ?? user.email ?? "—"}**\n` +
              (user.email ? `- 📧 Email: **${user.email}**\n` : "") +
              (user.role  ? `- 🔑 Role: **${user.role}**\n`  : "") +
              `\nTo sign out, use \`/logout\` or click the sign-out button in the header.`
            : "No user info available. Are you signed in?"
        ),
      "/users": () => executeAction("list_users"),
      "/logout": () => {
        /* Handled in AssistantPanel UI — shows confirmation modal */
        addAssistantMessage("To sign out, click the **Sign out** button (↩) in the panel header, or confirm below.");
      },
    };
    if (responses[cmd]) {
      responses[cmd]();
    } else {
      // Unknown slash command — send as natural text to LLM
      send(cmd.slice(1));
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

  // ── Direct action shortcuts (used by toolbar buttons) ─────────────────
  // These bypass the LLM entirely and call the API directly.
  const ACTION_LABELS = {
    list_docs:        "📋 List all documents",
    failed_docs:      "❌ Show failed documents",
    reprocess_failed: "🔄 Reprocess all failed documents",
    doc_stats:        "📊 Document statistics",
    accuracy_stats:   "📈 Accuracy dashboard",
    system_status:    "🟢 System status",
    list_users:       "👥 List all users",
  };

  const executeAction = useCallback(
    async (actionType) => {
      if (isTyping) return;
      setError(null);

      const label = ACTION_LABELS[actionType] ?? actionType;
      const userMsg = { id: crypto.randomUUID(), role: "user", content: label, timestamp: new Date(), pinned: false };
      setMessages((prev) => [...prev, userMsg]);
      setIsTyping(true);

      const assistantId = crypto.randomUUID();
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: "assistant", content: "", timestamp: new Date(), pinned: false, streaming: true },
      ]);

      try {
        const actionFn = handleDocumentIntent._actions[actionType];
        if (!actionFn) throw new Error(`Unknown action: ${actionType}`);
        const result = await actionFn();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: result.content,
                  toolResults: result.toolResults || [],
                  docList: result.docList ?? null,
                  docListTotal: result.docListTotal ?? null,
                  streaming: false,
                }
              : m
          )
        );
      } catch (err) {
        setError(err.message || "Action failed.");
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      } finally {
        setIsTyping(false);
      }
    },
    [isTyping]
  );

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
        user,
        send,
        executeAction,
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
