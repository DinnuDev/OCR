import {
  ApartmentOutlined,
  BarChartOutlined,
  ClearOutlined,
  CloudUploadOutlined,
  DashboardOutlined,
  ExperimentOutlined,
  ExpandOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  LogoutOutlined,
  MinusOutlined,
  ReloadOutlined,
  SendOutlined,
  SettingOutlined,
  ShrinkOutlined,
  TeamOutlined,
  UserOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { Tooltip } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext.jsx";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import MessageList from "./MessageList.jsx";
import QuickSuggestions from "./QuickSuggestions.jsx";
import "./assistant.css";

const SLASH_COMMANDS = [
  // ── Navigation ────────────────────────────────────────────────────
  { category: "Navigation", cmd: "/docs",      icon: "📄", desc: "Browse all documents" },
  { category: "Navigation", cmd: "/upload",    icon: "⬆️", desc: "Go to Upload page" },
  { category: "Navigation", cmd: "/schemas",   icon: "🔧", desc: "Open Schema Builder" },
  { category: "Navigation", cmd: "/workflows", icon: "⚡", desc: "Manage Workflows" },
  { category: "Navigation", cmd: "/accuracy",  icon: "📊", desc: "Accuracy Dashboard" },
  { category: "Navigation", cmd: "/training",  icon: "🧪", desc: "Training page" },
  { category: "Navigation", cmd: "/admin",     icon: "⚙️", desc: "Admin Panel" },
  // ── Actions ───────────────────────────────────────────────────────
  { category: "Actions", cmd: "/status",   icon: "🟢", desc: "Check system status" },
  { category: "Actions", cmd: "/stats",    icon: "📈", desc: "Document statistics" },
  { category: "Actions", cmd: "/failed",   icon: "❌", desc: "Show failed documents" },
  { category: "Actions", cmd: "/reprocess",icon: "🔄", desc: "Reprocess failed documents" },
  { category: "Actions", cmd: "/users",    icon: "👥", desc: "List all users (admin)" },
  { category: "Actions", cmd: "/me",       icon: "👤", desc: "Your profile info" },
  // ── Utility ───────────────────────────────────────────────────────
  { category: "Utility", cmd: "/help",   icon: "❓", desc: "Show available commands" },
  { category: "Utility", cmd: "/clear",  icon: "🗑️", desc: "Clear conversation history" },
  { category: "Utility", cmd: "/logout", icon: "🚪", desc: "Sign out of the app" },
];

export default function AssistantPanel() {
  const { isOpen, close, send, executeAction, clearHistory, isTyping, error } = useAssistant();
  const { user, signOut } = useAuth();
  const [text, setText] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const [cmdSelected, setCmdSelected] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const showCmdPopup = text.startsWith("/") && !isTyping;
  const filteredCmds = showCmdPopup
    ? SLASH_COMMANDS.filter((c) => c.cmd.startsWith(text.toLowerCase()))
    : [];
  // Group filtered commands by category for the popup
  const cmdCategories = filteredCmds.reduce((acc, cmd) => {
    const cat = cmd.category || "Other";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(cmd);
    return acc;
  }, {});

  const textareaRef = useRef(null);
  const panelRef = useRef(null);
  const navigate = useNavigate();

  // Focus textarea when panel opens
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        setClosing(false);
        textareaRef.current?.focus();
      }, 120);
    }
  }, [isOpen]);

  const handleClose = useCallback(() => {
    setClosing(true);
    setTimeout(() => close(), 160);
  }, [close]);

  const handleSend = useCallback(() => {
    const val = text.trim();
    if (!val || isTyping) return;
    // Intercept /logout locally — show confirmation UI
    if (val === "/logout") {
      setText("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      setShowLogoutConfirm(true);
      return;
    }
    setText("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    send(val);
    textareaRef.current?.focus();
  }, [text, isTyping, send]);

  const handleLogout = useCallback(async () => {
    setShowLogoutConfirm(false);
    close();
    await signOut();
  }, [close, signOut]);

  const selectCommand = useCallback((cmd) => {
    if (cmd === "/logout") {
      setText("");
      setCmdSelected(0);
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      setShowLogoutConfirm(true);
      return;
    }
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
      className={[
        "asst-panel",
        closing ? "asst-panel-closing" : "",
        isExpanded ? "asst-panel--expanded" : "",
      ].filter(Boolean).join(" ")}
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

      {/* Logout confirmation overlay */}
      {showLogoutConfirm && (
        <div className="asst-logout-confirm" role="alertdialog" aria-modal="true" aria-label="Sign out confirmation">
          <div className="asst-logout-card">
            <div className="asst-logout-icon" aria-hidden="true">
              <LogoutOutlined />
            </div>
            <p className="asst-logout-title">Sign out?</p>
            <p className="asst-logout-desc">
              You'll be returned to the login screen.
              {user?.username && <><br /><strong>{user.username}</strong></>}
            </p>
            <div className="asst-logout-btns">
              <button className="asst-logout-btn-cancel" onClick={() => setShowLogoutConfirm(false)}>
                Cancel
              </button>
              <button className="asst-logout-btn-confirm" onClick={handleLogout}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="asst-header">
        <div className="asst-header-left">
          <div className="asst-header-avatar" aria-hidden="true">🤖</div>
          <div className="asst-header-info">
            <div className="asst-header-title">Ask Amy</div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span className="asst-header-online-dot" aria-hidden="true" />
              <span className="asst-header-sub">
                {isTyping ? "Thinking…" : "AI Assistant · Ready"}
              </span>
            </div>
          </div>
          {user?.username && (
            <div className="asst-user-badge" title={`Signed in as ${user.username}`}>
              <UserOutlined style={{ fontSize: 10 }} />
              <span style={{ maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis" }}>
                {user.username}
              </span>
            </div>
          )}
        </div>

        <div className="asst-header-right">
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
          <Tooltip title={isExpanded ? "Shrink panel" : "Expand panel"} placement="bottom">
            <button
              className="asst-header-btn"
              onClick={() => setIsExpanded((v) => !v)}
              aria-label={isExpanded ? "Shrink panel" : "Expand panel"}
            >
              {isExpanded ? <ShrinkOutlined /> : <ExpandOutlined />}
            </button>
          </Tooltip>
          <Tooltip title="Sign out" placement="bottom">
            <button
              className="asst-header-btn asst-header-btn--danger"
              onClick={() => setShowLogoutConfirm(true)}
              aria-label="Sign out"
            >
              <LogoutOutlined />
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
        <div className="asst-toolbar-scroll-wrap">
        <div className="asst-action-toolbar">
          <Tooltip title="List all documents" placement="top">
            <button className="asst-action-btn" onClick={() => executeAction("list_docs")} disabled={isTyping}>
              <FileTextOutlined /> Docs
            </button>
          </Tooltip>
          <Tooltip title="Show failed documents" placement="top">
            <button className="asst-action-btn" onClick={() => executeAction("failed_docs")} disabled={isTyping}>
              <WarningOutlined /> Failed
            </button>
          </Tooltip>
          <Tooltip title="Reprocess failed documents" placement="top">
            <button className="asst-action-btn" onClick={() => executeAction("reprocess_failed")} disabled={isTyping}>
              <ReloadOutlined /> Reprocess
            </button>
          </Tooltip>
          <Tooltip title="Document statistics" placement="top">
            <button className="asst-action-btn" onClick={() => executeAction("doc_stats")} disabled={isTyping}>
              <BarChartOutlined /> Stats
            </button>
          </Tooltip>
          <div className="asst-action-toolbar-divider" />
          <Tooltip title="Accuracy dashboard" placement="top">
            <button className="asst-action-btn" onClick={() => executeAction("accuracy_stats")} disabled={isTyping}>
              <DashboardOutlined /> Accuracy
            </button>
          </Tooltip>
          <Tooltip title="Search documents" placement="top">
            <button className="asst-action-btn" onClick={() => send("Search documents")} disabled={isTyping}>
              <FileSearchOutlined /> Search
            </button>
          </Tooltip>
          <Tooltip title="System status" placement="top">
            <button className="asst-action-btn" onClick={() => executeAction("system_status")} disabled={isTyping}>
              <ExperimentOutlined /> Status
            </button>
          </Tooltip>
          <div className="asst-action-toolbar-divider" />
          <Tooltip title="Go to Upload page" placement="top">
            <button className="asst-action-btn" onClick={() => { navigate("/upload"); close(); }} disabled={isTyping}>
              <CloudUploadOutlined /> Upload
            </button>
          </Tooltip>
          <Tooltip title="Manage workflows" placement="top">
            <button className="asst-action-btn" onClick={() => { navigate("/workflows"); close(); }} disabled={isTyping}>
              <ApartmentOutlined /> Workflows
            </button>
          </Tooltip>
          <Tooltip title="Schema builder" placement="top">
            <button className="asst-action-btn" onClick={() => { navigate("/schemas"); close(); }} disabled={isTyping}>
              <SettingOutlined /> Schemas
            </button>
          </Tooltip>
          <Tooltip title="Admin panel" placement="top">
            <button className="asst-action-btn" onClick={() => { navigate("/admin"); close(); }} disabled={isTyping}>
              <TeamOutlined /> Admin
            </button>
          </Tooltip>
        </div>
        </div>{/* end asst-toolbar-scroll-wrap */}

        {/* Slash command popup — grouped by category */}
        {showCmdPopup && filteredCmds.length > 0 && (
          <div className="asst-cmd-popup" role="listbox" aria-label="Slash commands">
            <div className="asst-cmd-popup-header">Commands</div>
            {Object.entries(cmdCategories).map(([cat, items]) => (
              <div key={cat}>
                <div className="asst-cmd-category">{cat}</div>
                {items.map((item) => {
                  const globalIdx = filteredCmds.indexOf(item);
                  return (
                    <button
                      key={item.cmd}
                      className={`asst-cmd-item${globalIdx === cmdSelected ? " asst-cmd-item--selected" : ""}`}
                      onMouseEnter={() => setCmdSelected(globalIdx)}
                      onClick={() => selectCommand(item.cmd)}
                      role="option"
                      aria-selected={globalIdx === cmdSelected}
                      tabIndex={-1}
                    >
                      <span className="asst-cmd-item-icon" aria-hidden="true">{item.icon}</span>
                      <div className="asst-cmd-item-info">
                        <span className="asst-cmd-item-cmd">{item.cmd}</span>
                        <span className="asst-cmd-item-desc">{item.desc}</span>
                      </div>
                      {globalIdx === cmdSelected && (
                        <span className="asst-cmd-item-kbd" aria-hidden="true">↵</span>
                      )}
                    </button>
                  );
                })}
              </div>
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
          <Tooltip title="Send message" placement="left">
          <button
            className="asst-send-btn"
            onClick={handleSend}
            disabled={!text.trim() || isTyping}
            aria-label="Send message"
          >
            <SendOutlined style={{ fontSize: 13 }} />
          </button>
          </Tooltip>
        </div>
        <div className="asst-input-hint">
          <span>Enter to send · Shift+Enter for new line · / for commands</span>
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
