import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EyeOutlined,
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
  Button,
  Card,
  Col,
  Divider,
  List,
  message,
  Progress,
  Row,
  Space,
  Tag,
  Tooltip,
  Typography,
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

const { Title, Text, Paragraph } = Typography;
const { Dragger } = AntUpload;

const supportedFormats = [
  {
    type: "PDF",
    extensions: ".pdf",
    icon: <FilePdfOutlined style={{ color: "#ff4d4f" }} />,
  },
  {
    type: "Images",
    extensions: ".png, .jpg, .jpeg, .tiff, .tif",
    icon: <FileImageOutlined style={{ color: "#13c2c2" }} />,
  },
  {
    type: "Word",
    extensions: ".docx, .doc",
    icon: <FileWordOutlined style={{ color: "#1890ff" }} />,
  },
  {
    type: "Excel",
    extensions: ".xlsx, .xls",
    icon: <FileTextOutlined style={{ color: "#52c41a" }} />,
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
    if (ext === "pdf")
      return <FilePdfOutlined style={{ color: "#ff4d4f", fontSize: 24 }} />;
    if (["png", "jpg", "jpeg", "tiff", "tif"].includes(ext))
      return <FileImageOutlined style={{ color: "#13c2c2", fontSize: 24 }} />;
    if (["docx", "doc"].includes(ext))
      return <FileWordOutlined style={{ color: "#1890ff", fontSize: 24 }} />;
    return <FileTextOutlined style={{ color: "#52c41a", fontSize: 24 }} />;
  };

  const getStatusTag = (status) => {
    switch (status) {
      case "done":
        return (
          <Tag icon={<CheckCircleOutlined />} color="success">
            Completed
          </Tag>
        );
      case "error":
        return (
          <Tag icon={<CloseCircleOutlined />} color="error">
            Failed
          </Tag>
        );
      case "uploading":
        return (
          <Tag icon={<LoadingOutlined spin />} color="processing">
            Uploading
          </Tag>
        );
      case "processing":
        return (
          <Tag icon={<SyncOutlined spin />} color="processing">
            OCR Running
          </Tag>
        );
      case "interrupted":
        return (
          <Tooltip title="Upload was interrupted. Re-upload the file.">
            <Tag icon={<WarningOutlined />} color="warning">
              Interrupted
            </Tag>
          </Tooltip>
        );
      default:
        return <Tag>Pending</Tag>;
    }
  };

  const completedFiles = queue.filter((f) => f.status === "done");

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <Title level={2} style={{ margin: 0, fontWeight: 600 }}>
          Upload Documents
        </Title>
        <Text type="secondary" style={{ fontSize: 15, marginTop: 8, display: 'block' }}>
          Drag and drop or click to upload documents for OCR processing
        </Text>
      </div>

      <Row gutter={[24, 24]}>
        <Col xs={24} lg={16}>
          <Card bodyStyle={{ padding: 24 }}>
            <Dragger {...uploadProps} className="upload-dragger" style={{ minHeight: 180 }}>
              <p className="ant-upload-drag-icon">
                <InboxOutlined style={{ fontSize: 56, color: '#1890ff' }} />
              </p>
              <p className="ant-upload-text" style={{ fontSize: 18, fontWeight: 500, marginBottom: 8 }}>
                Drag & drop files here
              </p>
              <p className="ant-upload-hint" style={{ color: '#8c8c8c', fontSize: 14 }}>
                or click to browse • Max 50MB per file
              </p>
            </Dragger>

            {queue.length > 0 && (
              <>
                <Divider style={{ margin: '24px 0' }} />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 20,
                  }}
                >
                  <Text strong style={{ fontSize: 15 }}>Upload Queue ({queue.length})</Text>
                  {completedFiles.length > 0 && (
                    <Button
                      type="primary"
                      size="middle"
                      onClick={() => navigate("/documents")}
                    >
                      View Documents
                    </Button>
                  )}
                </div>
                <List
                  dataSource={queue}
                  renderItem={(file) => (
                    <List.Item
                      actions={[
                        file.status === "done" && (
                          <Button
                            type="link"
                            icon={<EyeOutlined />}
                            onClick={() =>
                              navigate(`/viewer/${file.documentId || file.uid}`)
                            }
                          >
                            View
                          </Button>
                        ),
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => handleRemove(file.uid)}
                        />,
                      ].filter(Boolean)}
                    >
                      <List.Item.Meta
                        avatar={getFileIcon(file.name)}
                        title={
                          <Space>
                            <Text ellipsis style={{ maxWidth: 300 }}>
                              {file.name}
                            </Text>
                            {getStatusTag(file.status)}
                          </Space>
                        }
                        description={
                          <Space direction="vertical" style={{ width: "100%" }}>
                            <Text type="secondary">
                              {(file.size / 1024 / 1024).toFixed(2)} MB
                            </Text>
                            {(file.status === "uploading" || file.status === "processing") && (
                              <Progress percent={file.percent} size="small" />
                            )}
                            {file.status === "error" && file.error && (
                              <Text type="danger" style={{ fontSize: 11 }}>{file.error}</Text>
                            )}
                          </Space>
                        }
                      />
                    </List.Item>
                  )}
                />
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={8}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Card title="Supported Formats" size="small" bodyStyle={{ padding: 16 }}>
              <List
                dataSource={supportedFormats}
                size="small"
                renderItem={(item) => (
                  <List.Item style={{ padding: '10px 0', borderBottom: 'none' }}>
                    <List.Item.Meta
                      avatar={item.icon}
                      title={<Text strong>{item.type}</Text>}
                      description={<Text type="secondary" style={{ fontSize: 13 }}>{item.extensions}</Text>}
                    />
                  </List.Item>
                )}
              />
            </Card>

            <Card title="Tips for Best Results" size="small" bodyStyle={{ padding: 16 }}>
              <ul style={{ margin: 0, paddingLeft: 20, color: '#595959' }}>
                <li style={{ marginBottom: 8 }}>Use 300+ DPI resolution</li>
                <li style={{ marginBottom: 8 }}>Align documents properly</li>
                <li style={{ marginBottom: 8 }}>Ensure clear, high contrast</li>
                <li style={{ marginBottom: 0 }}>Remove stains or marks</li>
              </ul>
            </Card>
          </Space>
        </Col>
      </Row>
    </div>
  );
}
