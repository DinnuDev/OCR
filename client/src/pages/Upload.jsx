import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  FileWordOutlined,
  InboxOutlined,
  LoadingOutlined,
  SyncOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Upload as AntUpload,
  Badge,
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Space,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import { useCallback, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  pollDocumentStatus,
  uploadDocument,
} from "../services/documentService";
import {
  addFile,
  markInterrupted,
  removeFile,
  updateFile,
} from "../store/uploadSlice";
import "./Upload.css";

const { Title, Text } = Typography;
const { Dragger } = AntUpload;

const supportedFormats = [
  {
    type: "PDF",
    extensions: ".pdf",
    color: "#ff4d4f",
    bg: "rgba(255,77,79,0.08)",
    icon: <FilePdfOutlined />,
  },
  {
    type: "Images",
    extensions: ".png .jpg .jpeg .tiff",
    color: "#13c2c2",
    bg: "rgba(19,194,194,0.08)",
    icon: <FileImageOutlined />,
  },
  {
    type: "Word",
    extensions: ".docx .doc",
    color: "#1890ff",
    bg: "rgba(24,144,255,0.08)",
    icon: <FileWordOutlined />,
  },
  {
    type: "Excel",
    extensions: ".xlsx .xls",
    color: "#52c41a",
    bg: "rgba(82,196,26,0.08)",
    icon: <FileExcelOutlined />,
  },
];

export default function UploadPage() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const queue = useSelector((state) => state.upload.queue);

  // Capture the queue at mount time so the resume effect can iterate the
  // persisted state without a stale-closure warning.
  const queueAtMount = useRef(queue);
  // Prevent double-polling in React StrictMode (effects run twice in dev).
  const polledSet = useRef(new Set());

  // ── On mount: recover from a previous session ──────────────────────────
  useEffect(() => {
    // Any entry stuck in "uploading" had its XHR killed by the refresh.
    dispatch(markInterrupted());

    // Any entry in "processing" already has a server-side document ID —
    // OCR was running but the tab was closed before it finished.
    queueAtMount.current
      .filter((f) => f.status === "processing" && f.documentId)
      .forEach((f) => {
        if (polledSet.current.has(f.uid)) return;
        polledSet.current.add(f.uid);

        message.info(`Resuming OCR for "${f.name}"…`, 3);

        pollDocumentStatus(f.documentId, (pct) =>
          dispatch(updateFile({ uid: f.uid, percent: pct }))
        )
          .then((result) => {
            dispatch(
              updateFile({
                uid: f.uid,
                status: "done",
                percent: 100,
                documentId: result.id,
              })
            );
            message.success(`"${f.name}" processing complete`);
          })
          .catch((err) => {
            dispatch(
              updateFile({ uid: f.uid, status: "error", error: err.message })
            );
          });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  // ── Upload a new file ───────────────────────────────────────────────────
  const processFile = useCallback(
    async (file) => {
      const uid = file.uid || `${Date.now()}-${Math.random()}`;

      // Add to persisted queue immediately (no File object — not serialisable)
      dispatch(
        addFile({ uid, name: file.name, size: file.size, status: "uploading", percent: 0 })
      );

      try {
        const result = await uploadDocument(
          file,
          // onProgress: drives the progress bar throughout the whole lifecycle
          (percent) => dispatch(updateFile({ uid, percent })),
          // onFileCreated: called as soon as the server assigns a document ID.
          // We persist it immediately so a refresh during OCR can be resumed.
          (docId) =>
            dispatch(updateFile({ uid, documentId: docId, status: "processing" }))
        );

        dispatch(
          updateFile({ uid, status: "done", percent: 100, documentId: result.id })
        );
        message.success(`${file.name} uploaded and processed successfully`);
      } catch (error) {
        dispatch(
          updateFile({ uid, status: "error", percent: 0, error: error.message })
        );
        message.error(`${file.name} upload failed: ${error.message}`);
      }
    },
    [dispatch]
  );

  const handleChange = (info) => {
    // Only handle new files being added via drag/select
    if (info.file.status === undefined) {
      processFile(info.file);
    }
  };

  const handleRemove = (uid) => {
    dispatch(removeFile(uid));
  };

  const uploadProps = {
    name: "file",
    multiple: true,
    accept: ".pdf,.png,.jpg,.jpeg,.tiff,.tif,.docx,.doc,.xlsx,.xls",
    fileList: [],
    onChange: handleChange,
    beforeUpload: (file) => {
      const isValidType = /\.(pdf|png|jpg|jpeg|tiff?|docx?|xlsx?)$/i.test(
        file.name,
      );
      if (!isValidType) {
        message.error(`${file.name} is not a supported file type`);
        return AntUpload.LIST_IGNORE;
      }
      const isLt50M = file.size / 1024 / 1024 < 50;
      if (!isLt50M) {
        message.error("File must be smaller than 50MB");
        return AntUpload.LIST_IGNORE;
      }
      return false;
    },
    showUploadList: false,
    customRequest: () => {},
  };

  const getFileIcon = (fileName) => {
    const ext = fileName.split(".").pop().toLowerCase();
    if (ext === "pdf") return { icon: <FilePdfOutlined />, color: "#ff4d4f", bg: "rgba(255,77,79,0.1)" };
    if (["png", "jpg", "jpeg", "tiff", "tif"].includes(ext)) return { icon: <FileImageOutlined />, color: "#13c2c2", bg: "rgba(19,194,194,0.1)" };
    if (["docx", "doc"].includes(ext)) return { icon: <FileWordOutlined />, color: "#1890ff", bg: "rgba(24,144,255,0.1)" };
    return { icon: <FileExcelOutlined />, color: "#52c41a", bg: "rgba(82,196,26,0.1)" };
  };

  const getStatusConfig = (status) => {
    switch (status) {
      case "done":       return { tag: <Tag icon={<CheckCircleOutlined />} color="success">Done</Tag>, barStatus: "success" };
      case "error":      return { tag: <Tag icon={<CloseCircleOutlined />} color="error">Failed</Tag>, barStatus: "exception" };
      case "uploading":  return { tag: <Tag icon={<LoadingOutlined spin />} color="processing">Uploading</Tag>, barStatus: "active" };
      case "processing": return { tag: <Tag icon={<SyncOutlined spin />} color="processing">OCR</Tag>, barStatus: "active" };
      case "interrupted":return { tag: <Tooltip title="Upload was interrupted. Re-upload the file."><Tag icon={<WarningOutlined />} color="warning">Interrupted</Tag></Tooltip>, barStatus: "exception" };
      default:           return { tag: <Tag icon={<ClockCircleOutlined />}>Pending</Tag>, barStatus: "normal" };
    }
  };

  const completedCount = queue.filter((f) => f.status === "done").length;
  const processingCount = queue.filter((f) => f.status === "uploading" || f.status === "processing").length;
  const errorCount = queue.filter((f) => f.status === "error").length;

  return (
    <div className="upload-page">
      {/* ── Page header ── */}
      <div className="upload-page-header">
        <div className="upload-page-header-left">
          <div className="upload-page-icon-wrap">
            <CloudUploadOutlined />
          </div>
          <div>
            <Title level={3} style={{ margin: 0, fontWeight: 700 }}>Upload Documents</Title>
            <Text type="secondary">Drop files to extract text with OCR — up to 50 MB each</Text>
          </div>
        </div>
        {queue.length > 0 && (
          <Button
            type="primary"
            icon={<ArrowRightOutlined />}
            onClick={() => navigate("/documents")}
            className="upload-view-docs-btn"
          >
            View Documents
          </Button>
        )}
      </div>

      {/* ── Full-width drop zone ── */}
      <Card className="upload-drop-card" styles={{ body: { padding: "20px" } }}>
        <Dragger {...uploadProps} className="upload-dragger">
          <div className="upload-dragger-inner">
            <div className="upload-dragger-icon-wrap">
              <InboxOutlined className="upload-dragger-icon" />
            </div>
            <div className="upload-dragger-text">
              <p className="upload-dragger-title">Drag &amp; drop files here</p>
              <p className="upload-dragger-hint">or <span className="upload-dragger-browse">click to browse</span> your computer</p>
            </div>
            <div className="upload-format-chips">
              {supportedFormats.map((f) => (
                <span key={f.type} className="upload-format-chip" style={{ color: f.color, background: f.bg, borderColor: f.color + "55" }}>
                  {f.type}
                </span>
              ))}
            </div>
          </div>
        </Dragger>
      </Card>

      {/* ── Queue + info cards ── */}
      <Row gutter={[24, 24]} align="top">
        {/* Queue — only rendered when there are files */}
        {queue.length > 0 && (
          <Col xs={24} xl={15}>
            <Card
              className="upload-queue-card"
              styles={{ body: { padding: 0 } }}
              title={
                <div className="upload-queue-header">
                  <Text strong>Queue</Text>
                  <div className="upload-queue-stats">
                    {processingCount > 0 && <Badge count={processingCount} color="#1677ff" />}
                    {completedCount > 0 && <Tag color="success" style={{ margin: 0 }}>{completedCount} done</Tag>}
                    {errorCount > 0 && <Tag color="error" style={{ margin: 0 }}>{errorCount} failed</Tag>}
                  </div>
                </div>
              }
            >
              <div className="upload-queue-list">
                {queue.map((file, i) => {
                  const { icon, color, bg } = getFileIcon(file.name);
                  const { tag, barStatus } = getStatusConfig(file.status);
                  const isActive = file.status === "uploading" || file.status === "processing";
                  return (
                    <div key={file.uid} className={`upload-queue-item${i === queue.length - 1 ? " last" : ""}`}>
                      <div className="upload-queue-item-icon" style={{ color, background: bg }}>
                        {icon}
                      </div>
                      <div className="upload-queue-item-body">
                        <div className="upload-queue-item-top">
                          <Text className="upload-queue-item-name" ellipsis title={file.name}>{file.name}</Text>
                          <div className="upload-queue-item-actions">
                            {tag}
                            {file.status === "done" && (
                              <Tooltip title="Open in viewer">
                                <Button
                                  type="text"
                                  size="small"
                                  icon={<EyeOutlined />}
                                  className="upload-queue-action-btn"
                                  onClick={() => navigate(`/viewer/${file.documentId || file.uid}`)}
                                />
                              </Tooltip>
                            )}
                            <Tooltip title="Remove">
                              <Button
                                type="text"
                                size="small"
                                danger
                                icon={<DeleteOutlined />}
                                className="upload-queue-action-btn"
                                onClick={() => handleRemove(file.uid)}
                              />
                            </Tooltip>
                          </div>
                        </div>
                        <div className="upload-queue-item-meta">
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {(file.size / 1024 / 1024).toFixed(2)} MB
                          </Text>
                          {file.status === "error" && file.error && (
                            <Text type="danger" style={{ fontSize: 12 }}>{file.error}</Text>
                          )}
                        </div>
                        {isActive && (
                          <Progress
                            percent={file.percent}
                            size="small"
                            status={barStatus}
                            showInfo={file.percent > 0}
                            strokeColor={file.status === "processing" ? "#722ed1" : "#1677ff"}
                            style={{ marginTop: 6 }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </Col>
        )}

        {/* Info cards — shift to full width when queue is empty */}
        <Col xs={24} xl={queue.length > 0 ? 9 : 24}>
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            {/* Supported formats */}
            <Card className="upload-info-card" title="Supported Formats" styles={{ body: { padding: "8px 16px 16px" } }}>
              <div className={`upload-formats-grid${queue.length === 0 ? " upload-formats-grid-wide" : ""}`}>
                {supportedFormats.map((fmt) => (
                  <div key={fmt.type} className="upload-format-card" style={{ borderColor: fmt.color + "44", background: fmt.bg }}>
                    <span className="upload-format-card-icon" style={{ color: fmt.color }}>{fmt.icon}</span>
                    <div>
                      <Text strong style={{ fontSize: 13, display: "block" }}>{fmt.type}</Text>
                      <Text type="secondary" style={{ fontSize: 11 }}>{fmt.extensions}</Text>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Tips */}
            <Card className="upload-info-card" title="Tips for Best Results" styles={{ body: { padding: "8px 16px 16px" } }}>
              <div className={`upload-tips-list${queue.length === 0 ? " upload-tips-list-wide" : ""}`}>
                {[
                  { icon: "🔍", text: "Use 300+ DPI resolution for sharp scans" },
                  { icon: "📐", text: "Align pages straight before scanning" },
                  { icon: "🌗", text: "Ensure high contrast between text and background" },
                  { icon: "✨", text: "Remove stains, shadows or marks from documents" },
                ].map(({ icon, text }) => (
                  <div key={text} className="upload-tip-item">
                    <span className="upload-tip-icon">{icon}</span>
                    <Text style={{ fontSize: 13 }}>{text}</Text>
                  </div>
                ))}
              </div>
            </Card>

            {/* Limits */}
            <Card className="upload-info-card upload-limits-card" styles={{ body: { padding: "12px 16px" } }}>
              <div className="upload-limits-row">
                <div className="upload-limit-item">
                  <Text type="secondary" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.5px" }}>Max file size</Text>
                  <Text strong style={{ fontSize: 18 }}>50 MB</Text>
                </div>
                <div className="upload-limit-divider" />
                <div className="upload-limit-item">
                  <Text type="secondary" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.5px" }}>Max batch</Text>
                  <Text strong style={{ fontSize: 18 }}>Unlimited</Text>
                </div>
                <div className="upload-limit-divider" />
                <div className="upload-limit-item">
                  <Text type="secondary" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.5px" }}>Formats</Text>
                  <Text strong style={{ fontSize: 18 }}>4 types</Text>
                </div>
              </div>
            </Card>
          </Space>
        </Col>
      </Row>
    </div>
  );
}
