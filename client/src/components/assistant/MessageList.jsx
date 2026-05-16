import { PushpinOutlined } from "@ant-design/icons";
import { useEffect, useRef } from "react";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import MessageBubble from "./MessageBubble.jsx";
import TypingIndicator from "./TypingIndicator.jsx";
import "./assistant.css";

export default function MessageList() {
  const { messages, isTyping, send } = useAssistant();
  const bottomRef = useRef(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isTyping]);

  const pinned = messages.filter((m) => m.pinned && m.role === "assistant");

  return (
    <>
      {/* Pinned messages section */}
      {pinned.length > 0 && (
        <div className="asst-pinned-section">
          <div className="asst-pinned-label">
            <PushpinOutlined /> Pinned
          </div>
          {pinned.map((m) => (
            <div
              key={m.id}
              className="asst-pinned-item"
              onClick={() => {
                const el = document.getElementById(`asst-msg-${m.id}`);
                el?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
              title={m.content}
            >
              {m.content.slice(0, 80)}{m.content.length > 80 ? "…" : ""}
            </div>
          ))}
        </div>
      )}

      {/* Messages */}
      <div className="asst-msg-list" role="log" aria-label="Conversation" aria-live="polite">
        {messages.map((msg, idx) => (
          <div key={msg.id} id={`asst-msg-${msg.id}`}>
            <MessageBubble
              msg={msg}
              isLast={idx === messages.length - 1}
            />
          </div>
        ))}

        {isTyping && <TypingIndicator />}

        <div ref={bottomRef} style={{ height: 1 }} />
      </div>
    </>
  );
}
