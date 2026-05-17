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
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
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
  Modal,
  Row,
  Space,
  Tag,
  Tooltip,
  TreeSelect,
  Typography,
  message,
} from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  getDocuments,
  pollDocumentStatus,
  uploadDocument,
} from "../../services/documentService";
import {
  buildFolderTree,
  getFolders,
} from "../../services/folderService";
import {
  addFile,
  markInterrupted,
  removeFile,
  updateFile,
} from "../../store/uploadSlice";
import "./Upload.css";

const { Title, Text } = Typography;
const { Dragger } = AntUpload;

import { SUPPORTED_FORMATS, UPLOAD_LIMITS } from "../../constants/ui";

export default function UploadPage() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const queue = useSelector((state) => state.upload.queue);

  const queueAtMount = useRef(queue);
  const polledSet = useRef(new Set());
  const existingDocNamesRef = useRef(new Set());

  const [folders, setFolders]                     = useState([]);
  const [selectedFolderId, setSelectedFolderId]   = useState(null);

  const folderTreeData = useMemo(() => {
    const toAnt = (nodes) =>
      nodes.map((n) => ({ value: n.id, title: n.name, children: n.children?.length ? toAnt(n.children) : undefined }));
    return toAnt(buildFolderTree(folders));
  }, [folders]);

  useEffect(() => {

    dispatch(markInterrupted());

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

  }, [dispatch]);

  useEffect(() => {
    getFolders().then(setFolders).catch(() => {});
    getDocuments().then((docs) => {
      existingDocNamesRef.current = new Set(docs.map((d) => d.name.toLowerCase()));
    }).catch(() => {});
  }, []);

  const processFile = useCallback(
    async (file) => {
      // ── Duplicate name check ──────────────────────────────────────────────────
      if (existingDocNamesRef.current.has(file.name.toLowerCase())) {
        const proceed = await new Promise((resolve) => {
          Modal.confirm({
            title:      "Possible duplicate",
            content:    `A document named "${file.name}" already exists. Upload anyway?`,
            okText:     "Upload anyway",
            cancelText: "Skip",
            onOk:       () => resolve(true),
            onCancel:   () => resolve(false),
          });
        });
        if (!proceed) return;
      }

      const uid = file.uid || `${Date.now()}-${Math.random()}`;

      dispatch(
        addFile({ uid, name: file.name, size: file.size, status: "uploading", percent: 0 })
      );

      try {
        const result = await uploadDocument(
          file,
          (percent) => dispatch(updateFile({ uid, percent })),
          (docId) =>
            dispatch(updateFile({ uid, documentId: docId, status: "processing" })),
          selectedFolderId,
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
    [dispatch, selectedFolderId]
  );

  const handleChange = (info) => {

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
    accept: ".pdf,.png,.jpg,.jpeg,.tiff,.tif,.bmp,.gif,.webp,.docx,.doc,.xlsx,.xls,.pptx,.ppt,.odt,.ods,.odp,.csv,.rtf,.txt",
    fileList: [],
    onChange: handleChange,
    beforeUpload: (file) => {
      const isValidType = UPLOAD_LIMITS.ACCEPTED_PATTERN.test(file.name);
      if (!isValidType) {
        message.error(`${file.name} is not a supported file type`);
        return AntUpload.LIST_IGNORE;
      }
      const isLt50M = file.size / 1024 / 1024 < UPLOAD_LIMITS.MAX_SIZE_MB;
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
    if (["png", "jpg", "jpeg", "tiff", "tif", "bmp", "gif", "webp"].includes(ext)) return { icon: <FileImageOutlined />, color: "#13c2c2", bg: "rgba(19,194,194,0.1)" };
    if (["docx", "doc", "odt", "rtf"].includes(ext)) return { icon: <FileWordOutlined />, color: "#1890ff", bg: "rgba(24,144,255,0.1)" };
    if (["xlsx", "xls", "ods", "csv"].includes(ext)) return { icon: <FileExcelOutlined />, color: "#52c41a", bg: "rgba(82,196,26,0.1)" };
    if (["pptx", "ppt", "odp"].includes(ext)) return { icon: <FilePptOutlined />, color: "#fa8c16", bg: "rgba(250,140,22,0.1)" };
    if (ext === "txt") return { icon: <FileTextOutlined />, color: "#8c8c8c", bg: "rgba(140,140,140,0.1)" };
    return { icon: <FileOutlined />, color: "#8c8c8c", bg: "rgba(140,140,140,0.1)" };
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

      <div className="upload-page-header">
        <div className="upload-page-header-left">
          <div className="upload-page-icon-wrap">
            <CloudUploadOutlined />
          </div>
          <div>
            <Title level={3} className="u-ui-101">Upload Documents</Title>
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

      <Card className="upload-drop-card" styles={{ body: { padding: "20px" } }}>
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ display: "block", marginBottom: 4, fontSize: 13 }}>
            Upload to folder <span style={{ fontWeight: 400 }}>(optional)</span>
          </Text>
          <TreeSelect
            style={{ width: "100%" }}
            placeholder="Root — no folder"
            treeData={folderTreeData}
            value={selectedFolderId}
            onChange={setSelectedFolderId}
            allowClear
            treeDefaultExpandAll
            showSearch
            treeLine
            treeNodeFilterProp="title"
          />
        </div>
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
              {SUPPORTED_FORMATS.map((f) => (
                <span key={f.type} className="upload-format-chip" style={{ color: f.color, background: f.bg, borderColor: f.color + "55" }}>
                  {f.type}
                </span>
              ))}
            </div>
          </div>
        </Dragger>
      </Card>

      <Row gutter={[24, 24]} align="top">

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
                    {completedCount > 0 && <Tag color="success" className="u-m-0">{completedCount} done</Tag>}
                    {errorCount > 0 && <Tag color="error" className="u-m-0">{errorCount} failed</Tag>}
                  </div>
                </div>
              }
            >
              <div className="upload-queue-list">
                {queue.map((file, i) => {
                  const { icon, color, bg } = getFileIcon(file.name);
                  const { tag } = getStatusConfig(file.status);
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
                          <Text type="secondary" className="u-fs-12">
                            {(file.size / 1024 / 1024).toFixed(2)} MB
                          </Text>
                          {file.status === "error" && file.error && (
                            <Text type="danger" className="u-fs-12">{file.error}</Text>
                          )}
                        </div>
                        {isActive && (
                          <div className="upload-progress-wrap">
                            <div className="upload-progress-track">
                              <div
                                className={`upload-progress-fill ${file.status}`}
                                style={{ width: `${file.percent > 0 ? file.percent : 8}%` }}
                              >
                                <span className="upload-shimmer" />
                              </div>
                            </div>
                            <div className="upload-progress-meta">
                              <span className="upload-phase-label">
                                {file.status === "processing" ? "Running OCR" : "Uploading"}
                              </span>
                              {file.percent > 0 && (
                                <span className={`upload-pct-badge ${file.status}`}>
                                  {file.percent}%
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </Col>
        )}

        <Col xs={24} xl={queue.length > 0 ? 9 : 24}>
          <Space direction="vertical" size={16} className="u-w-100pct">

            <Card className="upload-info-card" title="Supported Formats" styles={{ body: { padding: "8px 16px 16px" } }}>
              <div className={`upload-formats-grid${queue.length === 0 ? " upload-formats-grid-wide" : ""}`}>
                {SUPPORTED_FORMATS.map((fmt) => (
                  <div key={fmt.type} className="upload-format-card" style={{ borderColor: fmt.color + "44", background: fmt.bg }}>
                    <span className="upload-format-card-icon" style={{ color: fmt.color }}>{fmt.icon}</span>
                    <div>
                      <Text strong className="u-ui-4">{fmt.type}</Text>
                      <Text type="secondary" className="u-fs-11">{fmt.extensions}</Text>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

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
                    <Text className="u-fs-13">{text}</Text>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="upload-info-card upload-limits-card" styles={{ body: { padding: "12px 16px" } }}>
              <div className="upload-limits-row">
                <div className="upload-limit-item">
                  <Text type="secondary" className="u-upload-limit-item">Max file size</Text>
                  <Text strong className="u-fs-18">50 MB</Text>
                </div>
                <div className="upload-limit-divider" />
                <div className="upload-limit-item">
                  <Text type="secondary" className="u-upload-limit-item">Max batch</Text>
                  <Text strong className="u-fs-18">Unlimited</Text>
                </div>
                <div className="upload-limit-divider" />
                <div className="upload-limit-item">
                  <Text type="secondary" className="u-upload-limit-item">Formats</Text>
                  <Text strong className="u-fs-18">4 types</Text>
                </div>
              </div>
            </Card>
          </Space>
        </Col>
      </Row>
    </div>
  );
}
