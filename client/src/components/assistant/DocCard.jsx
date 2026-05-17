import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  FileTextOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { useNavigate } from "react-router-dom";
import { useAssistant } from "../../contexts/AssistantContext.jsx";
import "./assistant.css";

dayjs.extend(relativeTime);

const STATUS_CONFIG = {
  completed:  { Icon: CheckCircleOutlined,  color: "#10B981", bg: "rgba(16,185,129,0.12)",  label: "Completed",  spin: false },
  failed:     { Icon: CloseCircleOutlined,  color: "#EF4444", bg: "rgba(239,68,68,0.12)",   label: "Failed",     spin: false },
  processing: { Icon: SyncOutlined,         color: "#F59E0B", bg: "rgba(245,158,11,0.12)",  label: "Processing", spin: true  },
  pending:    { Icon: ClockCircleOutlined,  color: "#6366F1", bg: "rgba(99,102,241,0.12)",  label: "Pending",    spin: false },
};

function DocCard({ doc, onSelect }) {
  const navigate = useNavigate();
  const { close } = useAssistant();

  const cfg = STATUS_CONFIG[doc.status] ?? STATUS_CONFIG.pending;
  const { Icon } = cfg;

  const handleClick = () => {
    if (onSelect) {
      onSelect(doc);
    } else {
      navigate(`/viewer/${doc.id}`);
      close();
    }
  };

  const uploaded = doc.created_at ?? doc.uploaded_at ?? doc.timestamp;

  return (
    <div
      className="asst-doc-card"
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick();
        }
      }}
      aria-label={`Open document: ${doc.name ?? "Untitled"}`}
    >
      <div className="asst-doc-card-icon" aria-hidden="true">
        <FileTextOutlined />
      </div>

      <div className="asst-doc-card-body">
        <div className="asst-doc-card-name" title={doc.name}>
          {doc.name ?? "Untitled"}
        </div>
        {(doc.document_type || uploaded) && (
          <div className="asst-doc-card-type">
            {doc.document_type && <span>{doc.document_type}</span>}
            {doc.document_type && uploaded && <span style={{ margin: "0 4px", opacity: 0.4 }}>·</span>}
            {uploaded && <span>{dayjs(uploaded).fromNow()}</span>}
          </div>
        )}
        {doc.error && doc.status === "failed" && (
          <div className="asst-doc-card-meta" style={{ color: "#EF4444" }} title={doc.error}>
            {doc.error.length > 50 ? doc.error.slice(0, 47) + "…" : doc.error}
          </div>
        )}
      </div>

      <div
        className="asst-doc-card-status"
        style={{ background: cfg.bg, color: cfg.color }}
        aria-label={`Status: ${cfg.label}`}
      >
        <Icon spin={cfg.spin} style={{ fontSize: 11 }} />
        <span>{cfg.label}</span>
      </div>

      <ArrowRightOutlined className="asst-doc-card-arrow" aria-hidden="true" />
    </div>
  );
}

export function DocCardList({ docs = [], total = null, listTitle }) {
  const navigate = useNavigate();
  const { close } = useAssistant();
  const displayed = docs.slice(0, 10);
  const remaining = (total ?? docs.length) - displayed.length;

  return (
    <div className="asst-doc-list">
      {listTitle && <div className="asst-doc-list-title">{listTitle}</div>}
      {displayed.map((doc) => (
        <DocCard key={doc.id ?? doc.name} doc={doc} />
      ))}
      {remaining > 0 && (
        <div
          className="asst-doc-list-more"
          role="button"
          tabIndex={0}
          onClick={() => { navigate("/documents"); close(); }}
          onKeyDown={(e) => { if (e.key === "Enter") { navigate("/documents"); close(); } }}
        >
          +{remaining} more — view all documents →
        </div>
      )}
    </div>
  );
}

export default DocCard;
