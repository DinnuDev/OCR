import "./assistant.css";

export default function TypingIndicator() {
  return (
    <div className="asst-typing-row">
      <div className="asst-bubble-avatar asst-bubble-avatar--ai" aria-hidden="true">
        🤖
      </div>
      <div className="asst-typing-bubble" role="status" aria-label="Assistant is typing">
        <span className="asst-typing-dot" />
        <span className="asst-typing-dot" />
        <span className="asst-typing-dot" />
      </div>
    </div>
  );
}
