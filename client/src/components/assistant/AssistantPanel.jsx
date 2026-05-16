import {
  ClearOutlined,
  CloudUploadOutlined,
  MinusOutlined,
  RobotOutlined,
  SendOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { Button, Tooltip } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import MessageList from "./MessageList.jsx";
import QuickSuggestions from "./QuickSuggestions.jsx";
import "./assistant.css";

export default function AssistantPanel() {
  const { isOpen, close, send, clearHistory, isTyping, error } = useAssistant();
  const [text, setText] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const textareaRef = useRef(null);
  const panelRef = useRef(null);

  // Focus textarea when panel opens
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => textareaRef.current?.focus(), 120);
      setClosing(false);
    }
  }, [isOpen]);

  const handleClose = useCallback(() => {
    setClosing(true);
    setTimeout(() => close(), 160);
  }, [close]);

  const handleSend = useCallback(() => {
    const val = text.trim();
    if (!val || isTyping) return;
    setText("");
    send(val);
    textareaRef.current?.focus();
  }, [text, isTyping, send]);

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    // Escape to close
    if (e.key === "Escape") handleClose();
  }

  // Auto-resize textarea
  function handleInput(e) {
    const el = e.target;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
    setText(el.value);
  }

  // Drag-and-drop file upload via chat
  function handleDragOver(e) {
    e.preventDefault();
    setIsDragging(true);
  }
  function handleDragLeave(e) {
    if (!panelRef.current?.contains(e.relatedTarget)) setIsDragging(false);
  }
  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length > 0) {
      const names = files.map((f) => f.name).join(", ");
      send(`Upload file: ${names}`);
    }
  }

  // Paste image from clipboard
  function handlePaste(e) {
    const items = [...(e.clipboardData?.items || [])];
    const imageItem = items.find((it) => it.type.startsWith("image/"));
    if (imageItem) {
      e.preventDefault();
      const file = imageItem.getAsFile();
      if (file) send(`Upload image: ${file.name || "pasted-image.png"}`);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      ref={panelRef}
      className={`asst-panel${closing ? " asst-panel-closing" : ""}`}
      role="dialog"
      aria-label="AI Assistant"
      aria-modal="true"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag-over overlay */}
      {isDragging && (
        <div className="asst-drop-overlay" aria-hidden="true">
          <CloudUploadOutlined className="asst-drop-icon" />
          <span className="asst-drop-label">Drop file to upload</span>
        </div>
      )}

      {/* Header */}
      <header className="asst-header">
        <div className="asst-header-avatar" aria-hidden="true">
          🤖
        </div>
        <div className="asst-header-info">
          <div className="asst-header-title">Ask Amy</div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span className="asst-header-online-dot" aria-hidden="true" />
            <span className="asst-header-sub">
              {isTyping ? "Thinking…" : "Online"}
            </span>
          </div>
        </div>
        <div className="asst-header-actions">
          <Tooltip title="Clear conversation" placement="bottom">
            <button
              className="asst-header-btn"
              onClick={clearHistory}
              aria-label="Clear conversation"
            >
              <ClearOutlined />
            </button>
          </Tooltip>
          <Tooltip title="Minimise" placement="bottom">
            <button
              className="asst-header-btn"
              onClick={handleClose}
              aria-label="Close panel"
            >
              <MinusOutlined />
            </button>
          </Tooltip>
        </div>
      </header>

      {/* Messages */}
      <MessageList />

      {/* Error banner */}
      {error && (
        <div className="asst-error-bar" role="alert">
          <WarningOutlined />
          <span>{error}</span>
        </div>
      )}

      {/* Quick suggestions */}
      <QuickSuggestions />

      {/* Input area */}
      <div className="asst-input-area" onPaste={handlePaste}>
        <div className="asst-input-row">
          <textarea
            ref={textareaRef}
            className="asst-textarea"
            placeholder="Ask anything… or type / for commands"
            value={text}
            rows={1}
            onInput={handleInput}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="Message input"
            disabled={isTyping}
          />
          <button
            className="asst-send-btn"
            onClick={handleSend}
            disabled={!text.trim() || isTyping}
            aria-label="Send message"
          >
            <SendOutlined style={{ fontSize: 13 }} />
          </button>
        </div>
        <div className="asst-input-hint">
          Enter to send · Shift+Enter for new line · Ctrl+/ to toggle
        </div>
      </div>
    </div>
  );
}
