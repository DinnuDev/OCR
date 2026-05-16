import {
  CopyOutlined,
  DislikeOutlined,
  LikeOutlined,
  PushpinOutlined,
} from "@ant-design/icons";
import { Button, message as antMessage } from "antd";
import dayjs from "dayjs";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import InlineConfirm from "./InlineConfirm.jsx";
import ToolCard from "./ToolCard.jsx";
import "./assistant.css";

// Follow-up suggestions that appear after AI messages (demo — Phase 2+ derives these from LLM)
const FOLLOWUPS = [
  ["Tell me more", "How do I do that?", "Show me an example"],
  ["What else can you do?", "Navigate to documents", "Check accuracy"],
  ["Show failed documents", "Run a workflow", "Export a report"],
];
let followupIndex = 0;

export default function MessageBubble({ msg, isLast }) {
  const { pinMessage, reactMessage } = useAssistant();
  const isUser = msg.role === "user";
  const isAI = msg.role === "assistant";

  const timeStr = msg.timestamp
    ? dayjs(msg.timestamp).format("HH:mm")
    : "";

  function copyContent() {
    navigator.clipboard.writeText(msg.content).then(() =>
      antMessage.success("Copied", 1.5)
    );
  }

  // Show follow-up chips only on the last AI message (not streaming)
  const showFollowups = isAI && isLast && !msg.streaming && msg.content?.length > 20;
  const followups = showFollowups
    ? FOLLOWUPS[followupIndex % FOLLOWUPS.length]
    : [];

  return (
    <div className={`asst-bubble-row${isUser ? " asst-bubble-row--user" : ""}`}>
      {/* Avatar */}
      {!isUser && (
        <div className="asst-bubble-avatar asst-bubble-avatar--ai" aria-hidden="true">
          🤖
        </div>
      )}
      {isUser && (
        <div className="asst-bubble-avatar asst-bubble-avatar--user" aria-hidden="true">
          U
        </div>
      )}

      {/* Body */}
      <div className="asst-bubble-body">
        {/* Main bubble */}
        <div
          className={[
            "asst-bubble",
            isUser ? "asst-bubble--user" : "asst-bubble--ai",
            msg.streaming ? "asst-bubble--streaming" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {msg.pinned && !isUser && (
            <PushpinOutlined className="asst-pin-badge" aria-label="Pinned" />
          )}

          {/* Content */}
          {msg.content && (
            <div className="asst-md">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {msg.content}
              </ReactMarkdown>
            </div>
          )}

          {/* Tool result cards */}
          {msg.toolResults?.map((tr, i) => (
            <ToolCard key={i} event={tr} />
          ))}

          {/* Inline confirm */}
          {msg.inlineConfirm && (
            <InlineConfirm
              question={msg.inlineConfirm.question}
              yesLabel={msg.inlineConfirm.yes_label}
              noLabel={msg.inlineConfirm.no_label}
              onConfirm={msg.inlineConfirm.onConfirm}
              onCancel={msg.inlineConfirm.onCancel}
            />
          )}
        </div>

        {/* Timestamp + actions */}
        <div
          className="asst-bubble-actions"
          style={{ justifyContent: isUser ? "flex-end" : "flex-start" }}
        >
          <span className="asst-bubble-time">{timeStr}</span>

          {isAI && !msg.streaming && (
            <>
              <Button
                className={`asst-bubble-action-btn${msg.reaction === 1 ? " asst-bubble-action-btn--active" : ""}`}
                onClick={() => reactMessage(msg.id, 1)}
                title="Good response"
                aria-label="Thumbs up"
              >
                <LikeOutlined style={{ fontSize: 11 }} />
              </Button>
              <Button
                className={`asst-bubble-action-btn${msg.reaction === -1 ? " asst-bubble-action-btn--active" : ""}`}
                onClick={() => reactMessage(msg.id, -1)}
                title="Poor response"
                aria-label="Thumbs down"
              >
                <DislikeOutlined style={{ fontSize: 11 }} />
              </Button>
              <Button
                className="asst-bubble-action-btn"
                onClick={copyContent}
                title="Copy message"
                aria-label="Copy message"
              >
                <CopyOutlined style={{ fontSize: 11 }} />
              </Button>
              <Button
                className={`asst-bubble-action-btn${msg.pinned ? " asst-bubble-action-btn--active" : ""}`}
                onClick={() => pinMessage(msg.id)}
                title={msg.pinned ? "Unpin" : "Pin message"}
                aria-label={msg.pinned ? "Unpin" : "Pin"}
              >
                <PushpinOutlined style={{ fontSize: 11 }} />
              </Button>
            </>
          )}
        </div>

        {/* Follow-up suggestion chips */}
        {showFollowups && (
          <FollowupChips chips={followups} />
        )}
      </div>
    </div>
  );
}

function FollowupChips({ chips }) {
  const { send } = useAssistant();

  return (
    <div className="asst-followup-chips">
      {chips.map((chip) => (
        <button
          key={chip}
          className="asst-followup-chip"
          onClick={() => { send(chip); followupIndex++; }}
        >
          {chip}
        </button>
      ))}
    </div>
  );
}
