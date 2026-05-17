import {
  CopyOutlined,
  DislikeOutlined,
  LikeOutlined,
  PushpinOutlined,
  RetweetOutlined,
} from "@ant-design/icons";
import { message as antMessage, Tooltip } from "antd";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useNavigate } from "react-router-dom";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import InlineConfirm from "./InlineConfirm.jsx";
import ToolCard from "./ToolCard.jsx";
import { DocCardList } from "./DocCard.jsx";
import "./assistant.css";

dayjs.extend(relativeTime);

export default function MessageBubble({ msg }) {
  const { pinMessage, reactMessage, messages, send, isTyping } = useAssistant();
  const navigate = useNavigate();
  const isUser = msg.role === "user";
  const isAI = msg.role === "assistant";

  // Relative time — "just now", "2 minutes", etc.
  const timeStr = msg.timestamp ? dayjs(msg.timestamp).fromNow(true) : "";

  // Streaming but no content yet — show dots inside the bubble
  const isEmptyStreaming = msg.streaming && !msg.content;

  function copyContent() {
    navigator.clipboard.writeText(msg.content).then(() =>
      antMessage.success("Copied", 1.5)
    );
  }

  function handleRetry() {
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx > 0) {
      const prev = messages.slice(0, idx).reverse().find((m) => m.role === "user");
      if (prev) send(prev.content);
    }
  }

  // Custom markdown renderers for interactive results
  const mdComponents = {
    // Internal links → nav chip (React Router); external → new tab
    a({ href, children }) {
      const isInternal = href && (href.startsWith("/") || href.startsWith("#"));
      if (isInternal) {
        return (
          <button className="asst-nav-chip" onClick={() => navigate(href)}>
            <span className="asst-nav-chip-arrow" aria-hidden="true">↗</span>
            {children}
          </button>
        );
      }
      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    },
    // Wrap tables for horizontal scroll
    table({ children }) {
      return <div className="asst-md-table-wrap"><table>{children}</table></div>;
    },
    // Code blocks — add copy button on multi-line code
    code({ node, inline, className, children, ...props }) {
      if (inline) return <code className={className} {...props}>{children}</code>;
      const codeStr = String(children).replace(/\n$/, "");
      return (
        <div className="asst-md-code-block">
          <button
            className="asst-md-code-copy"
            onClick={() => { navigator.clipboard.writeText(codeStr); antMessage.success("Copied", 1.5); }}
            aria-label="Copy code"
          >
            <CopyOutlined style={{ fontSize: 10 }} />
          </button>
          <pre {...props}><code className={className}>{children}</code></pre>
        </div>
      );
    },
  };

  return (
    <div className={`asst-bubble-row${isUser ? " asst-bubble-row--user" : ""}`}>
      {/* Avatar */}
      {isAI && (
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
            msg.streaming && msg.content ? "asst-bubble--streaming" : "",
            isEmptyStreaming ? "asst-bubble--waiting" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {msg.pinned && isAI && (
            <PushpinOutlined className="asst-pin-badge" aria-label="Pinned" />
          )}

          {/* Typing dots when no content yet */}
          {isEmptyStreaming ? (
            <div className="asst-inline-dots" role="status" aria-label="Thinking">
              <span className="asst-typing-dot" />
              <span className="asst-typing-dot" />
              <span className="asst-typing-dot" />
            </div>
          ) : (
            msg.content && (
              <div className="asst-md">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
                  {msg.content}
                </ReactMarkdown>
              </div>
            )
          )}

          {/* Tool result cards (non-streaming only) */}
          {!isEmptyStreaming && msg.toolResults?.map((tr, i) => (
            <ToolCard key={i} event={tr} />
          ))}

          {/* Document card list — rendered as interactive cards instead of plain markdown */}
          {!isEmptyStreaming && msg.docList && msg.docList.length > 0 && (
            <DocCardList
              docs={msg.docList}
              total={msg.docListTotal}
              listTitle={msg.docList[0]?.status === "failed" ? "Failed documents" : "Recent documents"}
            />
          )}

          {/* Inline confirm */}
          {!isEmptyStreaming && msg.inlineConfirm && (
            <InlineConfirm
              question={msg.inlineConfirm.question}
              yesLabel={msg.inlineConfirm.yes_label}
              noLabel={msg.inlineConfirm.no_label}
              onConfirm={msg.inlineConfirm.onConfirm}
              onCancel={msg.inlineConfirm.onCancel}
            />
          )}
        </div>

        {/* Timestamp + hover-revealed actions */}
        {!isEmptyStreaming && (
          <div
            className="asst-bubble-actions"
            style={{ justifyContent: isUser ? "flex-end" : "flex-start" }}
          >
            <span className="asst-bubble-time">{timeStr}</span>

            {isAI && !msg.streaming && (
              <>
                <Tooltip title="Good response" placement="top">
                  <button
                    className={`asst-bubble-action-btn${msg.reaction === 1 ? " asst-bubble-action-btn--active" : ""}`}
                    onClick={() => reactMessage(msg.id, 1)}
                    aria-label="Thumbs up"
                  >
                    <LikeOutlined style={{ fontSize: 11 }} />
                  </button>
                </Tooltip>
                <Tooltip title="Poor response" placement="top">
                  <button
                    className={`asst-bubble-action-btn${msg.reaction === -1 ? " asst-bubble-action-btn--active" : ""}`}
                    onClick={() => reactMessage(msg.id, -1)}
                    aria-label="Thumbs down"
                  >
                    <DislikeOutlined style={{ fontSize: 11 }} />
                  </button>
                </Tooltip>
                <Tooltip title="Copy message" placement="top">
                  <button
                    className="asst-bubble-action-btn"
                    onClick={copyContent}
                    aria-label="Copy message"
                  >
                    <CopyOutlined style={{ fontSize: 11 }} />
                  </button>
                </Tooltip>
                <Tooltip title="Retry" placement="top">
                  <button
                    className="asst-bubble-action-btn"
                    onClick={handleRetry}
                    aria-label="Retry"
                    disabled={isTyping}
                  >
                    <RetweetOutlined style={{ fontSize: 11 }} />
                  </button>
                </Tooltip>
                <Tooltip title={msg.pinned ? "Unpin message" : "Pin message"} placement="top">
                  <button
                    className={`asst-bubble-action-btn${msg.pinned ? " asst-bubble-action-btn--active" : ""}`}
                    onClick={() => pinMessage(msg.id)}
                    aria-label={msg.pinned ? "Unpin" : "Pin"}
                  >
                    <PushpinOutlined style={{ fontSize: 11 }} />
                  </button>
                </Tooltip>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
