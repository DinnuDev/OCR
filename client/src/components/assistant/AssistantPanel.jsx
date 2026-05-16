import {
  BarChartOutlined,
  ClearOutlined,
  CloudUploadOutlined,
  FileTextOutlined,
  MinusOutlined,
  ReloadOutlined,
  SendOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { Tooltip } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import MessageList from "./MessageList.jsx";
import QuickSuggestions from "./QuickSuggestions.jsx";
import "./assistant.css";

const SLASH_COMMANDS = [
  { cmd: "/clear",     icon: "🗑️",  desc: "Clear conversation history" },
  { cmd: "/help",      icon: "❓",  desc: "Show available commands" },
  { cmd: "/status",    icon: "🟢",  desc: "Check system status" },
  { cmd: "/docs",      icon: "📄",  desc: "Browse all documents" },
  { cmd: "/upload",    icon: "⬆️",  desc: "Go to Upload page" },
  { cmd: "/schemas",   icon: "🔧",  desc: "Open Schema Builder" },
  { cmd: "/workflows", icon: "⚡",  desc: "Manage Workflows" },
  { cmd: "/accuracy",  icon: "📊",  desc: "Accuracy Dashboard" },
  { cmd: "/admin",     icon: "⚙️",  desc: "Admin Panel" },
];

export default function AssistantPanel() {
  const { isOpen, close, send, executeAction, clearHistory, isTyping, error } = useAssistant();
  const [text, setText] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const [cmdSelected, setCmdSelected] = useState(0);

  const showCmdPopup = text.startsWith("/") && !isTyping;
  const filteredCmds = showCmdPopup
    ? SLASH_COMMANDS.filter((c) => c.cmd.startsWith(text.toLowerCase()))
    : [];
  const textareaRef = useRef(null);
  const panelRef = useRef(null);
  const navigate = useNavigate();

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
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    send(val);
    textareaRef.current?.focus();
  }, [text, isTyping, send]);

  const selectCommand = useCallback((cmd) => {
    setText("");
    setCmdSelected(0);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    send(cmd);
    textareaRef.current?.focus();
  }, [send]);

  function handleKeyDown(e) {
    // Command popup navigation
    if (showCmdPopup && filteredCmds.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCmdSelected((s) => (s + 1) % filteredCmds.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setCmdSelected((s) => (s - 1 + filteredCmds.length) % filteredCmds.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        selectCommand(filteredCmds[Math.min(cmdSelected, filteredCmds.length - 1)].cmd);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setText("");
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === "Escape") handleClose();
  }

  // Auto-resize textarea — reset cmdSelected on every keystroke
  function handleInput(e) {
    const el = e.target;
    setText(el.value);
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
    setCmdSelected(0);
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
              {isTyping ? "Thinking…" : "AI Assistant · Ready"}
            </span>
          </div>
        </div>
        <div className="asst-header-actions">
          <Tooltip title="Clear conversation" placement="bottom">
            <button
              className="asst-header-btn"
              onClick={clearHistory}
              aria-label="Clear conversation"
              disabled={isTyping}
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
          <span className="asst-error-icon"><WarningOutlined /></span>
          <span className="asst-error-text">{error}</span>
        </div>
      )}

      {/* Quick suggestions */}
      <QuickSuggestions />

      {/* Input area */}
      <div className="asst-input-area" onPaste={handlePaste}>

        {/* Quick-action toolbar */}
        <div className="asst-action-toolbar">
          <Tooltip title="List all documents" placement="top">
            <button
              className="asst-action-btn"
              onClick={() => executeAction("list_docs")}
              disabled={isTyping}
            >
              <FileTextOutlined /> Docs
            </button>
          </Tooltip>
          <Tooltip title="Show failed documents" placement="top">
            <button
              className="asst-action-btn"
              onClick={() => executeAction("failed_docs")}
              disabled={isTyping}
            >
              <WarningOutlined /> Failed
            </button>
          </Tooltip>
          <Tooltip title="Reprocess failed documents" placement="top">
            <button
              className="asst-action-btn"
              onClick={() => executeAction("reprocess_failed")}
              disabled={isTyping}
            >
              <ReloadOutlined /> Reprocess
            </button>
          </Tooltip>
          <Tooltip title="Document statistics" placement="top">
            <button
              className="asst-action-btn"
              onClick={() => executeAction("doc_stats")}
              disabled={isTyping}
            >
              <BarChartOutlined /> Stats
            </button>
          </Tooltip>
          <div className="asst-action-toolbar-divider" />
          <Tooltip title="Go to Upload page" placement="top">
            <button
              className="asst-action-btn"
              onClick={() => { navigate("/upload"); close(); }}
              disabled={isTyping}
            >
              <CloudUploadOutlined /> Upload
            </button>
          </Tooltip>
        </div>

        {/* Slash command popup */}
        {showCmdPopup && filteredCmds.length > 0 && (
          <div className="asst-cmd-popup" role="listbox" aria-label="Slash commands">
            <div className="asst-cmd-popup-header">Commands</div>
            {filteredCmds.map((item, i) => (
              <button
                key={item.cmd}
                className={`asst-cmd-item${i === cmdSelected ? " asst-cmd-item--selected" : ""}`}
                onMouseEnter={() => setCmdSelected(i)}
                onClick={() => selectCommand(item.cmd)}
                role="option"
                aria-selected={i === cmdSelected}
                tabIndex={-1}
              >
                <span className="asst-cmd-item-icon" aria-hidden="true">{item.icon}</span>
                <div className="asst-cmd-item-info">
                  <span className="asst-cmd-item-cmd">{item.cmd}</span>
                  <span className="asst-cmd-item-desc">{item.desc}</span>
                </div>
                {i === cmdSelected && (
                  <span className="asst-cmd-item-kbd" aria-hidden="true">↵</span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Text input row */}
        <div className="asst-input-row">
          <textarea
            ref={textareaRef}
            className="asst-textarea"
            placeholder="Ask anything… or type / for commands"
            value={text}
            rows={1}
            onInput={handleInput}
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
          <span>Enter to send · Shift+Enter for new line</span>
          {text.length > 100 && (
            <span className="asst-char-count" style={{
              marginLeft: "auto",
              color: text.length > 800 ? "#EF4444" : undefined,
            }}>
              {text.length}/1000
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
