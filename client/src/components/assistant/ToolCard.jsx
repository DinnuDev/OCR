import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DownloadOutlined,
  FilterOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  RobotOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { message } from "antd";
import { useNavigate } from "react-router-dom";
import "./assistant.css";

const TOOL_META = {
  navigate:          { icon: <ArrowRightOutlined />,   label: "Navigating" },
  open_viewer:       { icon: <FolderOpenOutlined />,   label: "Opening Document" },
  show_filter:       { icon: <FilterOutlined />,       label: "Applying Filter" },
  trigger_download:  { icon: <DownloadOutlined />,     label: "Downloading" },
  copy_to_clipboard: { icon: <CopyOutlined />,         label: "Copied" },
  refresh_data:      { icon: <ReloadOutlined />,       label: "Refreshing Data" },
  get_document_stats:{ icon: <RobotOutlined />,        label: "Fetching Stats" },
  search_documents:  { icon: <FilterOutlined />,       label: "Searching Documents" },
  default:           { icon: <CheckCircleOutlined />,  label: "Tool Result" },
};

export default function ToolCard({ event, onAction }) {
  const navigate = useNavigate();

  if (!event) return null;

  const { tool, payload, error } = event;
  const meta = TOOL_META[tool] || TOOL_META.default;
  const isError = !!error;

  // Execute frontend-side tools
  function handleFrontendTool() {
    if (!tool || !payload) return;
    switch (tool) {
      case "navigate":
        navigate(payload.path);
        break;
      case "open_viewer":
        navigate(`/viewer/${payload.doc_id}`);
        break;
      case "copy_to_clipboard":
        navigator.clipboard.writeText(payload.text).then(() =>
          message.success("Copied to clipboard")
        );
        break;
      case "show_notification":
        message[payload.type || "info"]?.(payload.message);
        break;
      case "trigger_download_url":
        if (payload.url) {
          const a = document.createElement("a");
          a.href = payload.url;
          a.download = payload.filename || "download";
          a.click();
        }
        break;
      case "set_theme": {
        const html = document.documentElement;
        html.setAttribute("data-theme", payload.theme || "light");
        break;
      }
      default:
        onAction?.(tool, payload);
    }
  }

  return (
    <div
      className={`asst-tool-card${isError ? " asst-tool-card-error" : ""}`}
      onClick={handleFrontendTool}
      style={{ cursor: !isError && tool ? "pointer" : "default" }}
      role={!isError ? "button" : undefined}
      tabIndex={!isError ? 0 : undefined}
      onKeyDown={(e) => e.key === "Enter" && handleFrontendTool()}
    >
      <span className="asst-tool-card-icon">
        {isError ? <WarningOutlined /> : meta.icon}
      </span>
      <div className="asst-tool-card-body">
        <div className="asst-tool-card-title">{meta.label}</div>
        <div className="asst-tool-card-content">
          {isError
            ? error
            : payload
              ? renderPayload(tool, payload)
              : tool}
        </div>
      </div>
    </div>
  );
}

function renderPayload(tool, payload) {
  if (!payload || typeof payload !== "object") return String(payload ?? "");
  switch (tool) {
    case "navigate":
    case "open_viewer":
      return payload.path || `doc: ${payload.doc_id}`;
    case "show_filter":
      return Object.entries(payload)
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
    case "copy_to_clipboard":
      return `"${String(payload.text || "").slice(0, 60)}${(payload.text || "").length > 60 ? "…" : ""}"`;
    default:
      // Generic: show first few keys
      return Object.entries(payload)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${String(v).slice(0, 40)}`)
        .join(" · ");
  }
}
