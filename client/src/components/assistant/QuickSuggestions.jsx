import { useLocation } from "react-router-dom";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import "./assistant.css";

// Context-aware chips per route
const CHIPS_BY_PAGE = {
  "/":               ["How many documents are there?", "Show failed documents", "What's in the queue?"],
  "/dashboard":      ["How many documents failed today?", "Show queue status", "Any stuck documents?"],
  "/documents":      ["Find failed documents", "Re-process all failed", "Documents without extraction"],
  "/upload":         ["What file types are supported?", "How do I set a document type?", "Check upload status"],
  "/accuracy-dashboard": ["Worst accuracy fields", "Is accuracy improving?", "Export accuracy report"],
  "/rule-builder":   ["What rules exist?", "How to create a rule?", "Reload rules"],
  "/schema-builder": ["List all schemas", "Reload schemas", "Which schema is for invoices?"],
  "/training":       ["How many training samples?", "Go to training studio", "What document types have training?"],
  "/admin-panel":    ["List all users", "Show system settings", "Test LLM connection"],
  "/workflows":      ["List active workflows", "Most used workflow", "Navigate to workflow builder"],
};

const DEFAULT_CHIPS = [
  "What can you do?",
  "Show system status",
  "Navigate to documents",
];

export default function QuickSuggestions() {
  const { send } = useAssistant();
  const location = useLocation();

  // Match exact path or prefix
  const pathname = location.pathname;
  const chips =
    CHIPS_BY_PAGE[pathname] ||
    Object.entries(CHIPS_BY_PAGE).find(([k]) => pathname.startsWith(k) && k !== "/")?.[1] ||
    DEFAULT_CHIPS;

  return (
    <div className="asst-suggestions" aria-label="Quick suggestions">
      {chips.map((chip) => (
        <button
          key={chip}
          className="asst-chip"
          onClick={() => send(chip)}
          aria-label={`Quick action: ${chip}`}
        >
          {chip}
        </button>
      ))}
    </div>
  );
}
