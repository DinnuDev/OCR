import { useLocation } from "react-router-dom";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import "./assistant.css";

// Context-aware chips per route — shown in a wrapped grid so all are visible
const CHIPS_BY_PAGE = {
  "/":               ["How many documents are there?", "Show failed documents", "What's in the queue?", "System status"],
  "/dashboard":      ["How many documents failed today?", "Show queue status", "Any stuck documents?", "System summary"],
  "/documents":      ["Find failed documents", "Re-process all failed", "Documents without extraction", "How many completed?"],
  "/upload":         ["What file types are supported?", "How do I set a document type?", "Check upload status", "Supported formats"],
  "/accuracy-dashboard": ["Worst accuracy fields", "Is accuracy improving?", "Export accuracy report", "Best document type"],
  "/rule-builder":   ["What rules exist?", "How to create a rule?", "Rules for invoices", "Reload rules"],
  "/schema-builder": ["List all schemas", "Reload schemas", "Which schema is for invoices?", "How many fields?"],
  "/training":       ["How many training samples?", "What document types have training?", "Navigate to docs"],
  "/admin-panel":    ["List all users", "Show system settings", "Test LLM connection", "MFA status"],
  "/workflows":      ["List active workflows", "Most used workflow", "Recent workflow runs", "Failed workflows"],
};

const DEFAULT_CHIPS = [
  "What can you do?",
  "Show system status",
  "Navigate to documents",
  "How do I upload a file?",
];

export default function QuickSuggestions() {
  const { send, isTyping } = useAssistant();
  const location = useLocation();

  const pathname = location.pathname;
  const chips =
    CHIPS_BY_PAGE[pathname] ||
    Object.entries(CHIPS_BY_PAGE).find(([k]) => pathname.startsWith(k) && k !== "/")?.[1] ||
    DEFAULT_CHIPS;

  return (
    <div className="asst-suggestions-section" aria-label="Quick suggestions">
      <div className="asst-suggestions-label">Quick actions</div>
      <div className="asst-suggestions">
        {chips.map((chip) => (
          <button
            key={chip}
            className="asst-chip"
            onClick={() => send(chip)}
            disabled={isTyping}
            aria-label={`Quick action: ${chip}`}
            title={chip}
          >
            {chip}
          </button>
        ))}
      </div>
    </div>
  );
}
