import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  CloudServerOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FileWordOutlined,
  InboxOutlined,
  LoadingOutlined,
  PlusOutlined,
  ReloadOutlined,
  RocketOutlined,
  ThunderboltOutlined,
  UploadOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  List,
  message,
  Modal,
  Progress,
  Row,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from "antd";
import clsx from "clsx";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  checkHealth,
  getDocumentStats,
  getRecentDocuments,
  uploadDocument,
} from "../services/documentService";

dayjs.extend(relativeTime);

const { Title, Text, Paragraph } = Typography;

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const FILE_TYPE_CONFIG = {
  pdf: {
    icon: <FilePdfOutlined />,
    color: "#ff4d4f",
    label: "PDF",
    tagClass: "file-tag-pdf",
  },
  png: {
    icon: <FileImageOutlined />,
    color: "#13c2c2",
    label: "PNG",
    tagClass: "file-tag-image",
  },
  jpg: {
    icon: <FileImageOutlined />,
    color: "#13c2c2",
    label: "JPG",
    tagClass: "file-tag-image",
  },
  jpeg: {
    icon: <FileImageOutlined />,
    color: "#13c2c2",
    label: "JPEG",
    tagClass: "file-tag-image",
  },
  tiff: {
    icon: <FileImageOutlined />,
    color: "#722ed1",
    label: "TIFF",
    tagClass: "file-tag-image",
  },
  tif: {
    icon: <FileImageOutlined />,
    color: "#722ed1",
    label: "TIF",
    tagClass: "file-tag-image",
  },
  docx: {
    icon: <FileWordOutlined />,
    color: "#1890ff",
    label: "DOCX",
    tagClass: "file-tag-doc",
  },
  doc: {
    icon: <FileWordOutlined />,
    color: "#1890ff",
    label: "DOC",
    tagClass: "file-tag-doc",
  },
  xlsx: {
    icon: <FileExcelOutlined />,
    color: "#52c41a",
    label: "XLSX",
    tagClass: "file-tag-excel",
  },
  xls: {
    icon: <FileExcelOutlined />,
    color: "#52c41a",
    label: "XLS",
    tagClass: "file-tag-excel",
  },
};

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    total: 0,
    processed: 0,
    pending: 0,
    failed: 0,
    thisWeek: 0,
    successRate: 0,
    storageUsed: 0,
    byType: [],
  });
  const [recentDocs, setRecentDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [healthStatus, setHealthStatus] = useState(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsData, recentData, health] = await Promise.all([
        getDocumentStats(),
        getRecentDocuments(5),
        checkHealth(),
      ]);
      setStats(statsData);
      setRecentDocs(recentData);
      setHealthStatus(health);
    } catch (error) {
      console.error("Failed to load dashboard data:", error);
      setHealthStatus({ status: "offline", tesseract: { installed: false } });
    } finally {
      setLoading(false);
    }
  }, []);

  const processFile = useCallback(
    async (file) => {
      const uid = file.uid || `${Date.now()}-${Math.random()}`;
      const entry = { uid, name: file.name, size: file.size, status: "uploading", percent: 0 };
      setUploadFiles((prev) => [...prev, entry]);

      try {
        const result = await uploadDocument(file, (percent) => {
          setUploadFiles((prev) =>
            prev.map((f) => (f.uid === uid ? { ...f, percent } : f)),
          );
        });
        setUploadFiles((prev) =>
          prev.map((f) =>
            f.uid === uid ? { ...f, status: "done", percent: 100, docId: result.id } : f,
          ),
        );
        message.success(`${file.name} uploaded successfully`);
        loadData();
      } catch (error) {
        setUploadFiles((prev) =>
          prev.map((f) =>
            f.uid === uid ? { ...f, status: "error", percent: 0 } : f,
          ),
        );
        message.error(`${file.name} failed: ${error.message}`);
      }
    },
    [loadData],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const columns = [
    {
      title: "Document",
      dataIndex: "name",
      key: "name",
      render: (text, record) => {
        const config = FILE_TYPE_CONFIG[record.type] || {
          icon: <FileTextOutlined />,
          color: "#666",
        };
        return (
          <Space>
            <span style={{ color: config.color, fontSize: 18 }}>
              {config.icon}
            </span>
            <div>
              <Text strong style={{ display: "block" }}>
                {text}
              </Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {record.size}
              </Text>
            </div>
          </Space>
        );
      },
    },
    {
      title: "Type",
      dataIndex: "type",
      key: "type",
      width: 90,
      render: (type) => {
        const config = FILE_TYPE_CONFIG[type];
        return config ? (
          <Tag className={config.tagClass}>{config.label}</Tag>
        ) : (
          <Tag>{type.toUpperCase()}</Tag>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 120,
      render: (status) => (
        <Tag
          icon={
            status === "completed" ? (
              <CheckCircleOutlined />
            ) : (
              <ClockCircleOutlined />
            )
          }
          color={status === "completed" ? "success" : "warning"}
        >
          {status.charAt(0).toUpperCase() + status.slice(1)}
        </Tag>
      ),
    },
    {
      title: "Uploaded",
      dataIndex: "uploadedAt",
      key: "uploadedAt",
      width: 140,
      render: (date) => (
        <Tooltip title={dayjs(date).format("YYYY-MM-DD HH:mm:ss")}>
          <Text type="secondary">{dayjs(date).fromNow()}</Text>
        </Tooltip>
      ),
    },
    {
      title: "",
      key: "action",
      width: 80,
      render: (_, record) => (
        <Button
          type="text"
          icon={<EyeOutlined />}
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/viewer/${record.id}`);
          }}
        >
          View
        </Button>
      ),
    },
  ];

  const isEmpty = !loading && stats.total === 0;

  // Build list of health issues to display
  const healthIssues = [];
  if (healthStatus) {
    if (healthStatus.status === "offline") {
      healthIssues.push({
        type: "error",
        msg: "OCR server is offline. Start the backend server to enable uploads and processing.",
      });
    } else {
      if (!healthStatus.tesseract?.installed) {
        healthIssues.push({
          type: "error",
          msg: "Tesseract OCR is not installed. OCR processing will not work until Tesseract is available on the server.",
        });
      }
      if (healthStatus.tesseract?.installed && healthStatus.tesseract?.languages?.length === 0) {
        healthIssues.push({
          type: "warning",
          msg: "No OCR language packs found. Install at least one language pack (e.g. eng) for Tesseract.",
        });
      }
      if (healthStatus.directories && !healthStatus.directories.uploads) {
        healthIssues.push({
          type: "warning",
          msg: "Upload directory is missing on the server. File uploads may fail.",
        });
      }
      if (healthStatus.directories && !healthStatus.directories.results) {
        healthIssues.push({
          type: "warning",
          msg: "Results directory is missing on the server. OCR results may not be saved.",
        });
      }
    }
  }

  return (
    <div>
      {/* ===== Welcome Banner ===== */}
      <div className="welcome-banner">
        <Row justify="space-between" align="middle">
          <Col>
            <Title level={3} style={{ color: "#fff", margin: 0 }}>
              {getGreeting()}!
            </Title>
            <p className="welcome-subtitle">
              {isEmpty
                ? "Welcome to OCR Document System. Upload your first document to get started."
                : `You have ${stats.total} document${stats.total !== 1 ? "s" : ""} in your library. ${
                    stats.pending > 0
                      ? `${stats.pending} pending processing.`
                      : "All caught up!"
                  }`}
            </p>
            <Space>
              <Button
                type="primary"
                icon={<UploadOutlined />}
                size="large"
                onClick={() => setUploadModalOpen(true)}
                style={{
                  background: "rgba(255,255,255,0.2)",
                  borderColor: "rgba(255,255,255,0.4)",
                }}
              >
                Upload Document
              </Button>
              <Button
                icon={<ReloadOutlined />}
                onClick={loadData}
                loading={loading}
                style={{
                  color: "#fff",
                  borderColor: "rgba(255,255,255,0.3)",
                  background: "transparent",
                }}
              >
                Refresh
              </Button>
            </Space>
          </Col>
          <Col>
            {healthStatus && (
              <Tooltip
                title={
                  healthStatus.status === "healthy"
                    ? `OCR Engine Online | Tesseract: ${healthStatus.tesseract?.installed ? "Installed" : "Missing"}`
                    : "OCR Engine Offline"
                }
              >
                <div
                  style={{
                    background: "rgba(255,255,255,0.1)",
                    borderRadius: 8,
                    padding: "8px 16px",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <span
                    className={clsx("health-dot", {
                      online: healthStatus.status === "healthy",
                      offline: healthStatus.status !== "healthy",
                    })}
                  />
                  <Text style={{ color: "#fff", fontSize: 13 }}>
                    <CloudServerOutlined style={{ marginRight: 4 }} />
                    {healthStatus.status === "healthy"
                      ? "OCR Engine Online"
                      : "Engine Offline"}
                  </Text>
                </div>
              </Tooltip>
            )}
          </Col>
        </Row>
      </div>

      {/* ===== Dependency / Health Alerts ===== */}
      {healthIssues.length > 0 && (
        <div style={{ marginBottom: 16, display: "flex", flexDirection: "column", gap: 8 }}>
          {healthIssues.map((issue, i) => (
            <Alert
              key={i}
              type={issue.type}
              message={issue.msg}
              icon={
                issue.type === "error" ? (
                  <ExclamationCircleOutlined />
                ) : (
                  <WarningOutlined />
                )
              }
              showIcon
              closable
              banner
            />
          ))}
        </div>
      )}

      {isEmpty ? (
        /* ===== Onboarding Empty State ===== */
        <Card>
          <div className="onboarding-empty">
            <RocketOutlined
              style={{
                fontSize: 48,
                color: "var(--color-primary)",
                marginBottom: 16,
              }}
            />
            <Title level={4}>Get started with OCR Document System</Title>
            <Paragraph
              type="secondary"
              style={{ maxWidth: 500, margin: "0 auto 32px" }}
            >
              Upload documents like PDFs, images, or Office files and extract
              text using Optical Character Recognition. Here is how it works:
            </Paragraph>
            <div className="onboarding-steps">
              <div className="onboarding-step">
                <div className="onboarding-step-number">1</div>
                <UploadOutlined className="onboarding-step-icon" />
                <Text strong>Upload</Text>
                <Text type="secondary" style={{ fontSize: 12, marginTop: 4 }}>
                  Drag and drop your documents
                </Text>
              </div>
              <div className="onboarding-step">
                <div className="onboarding-step-number">2</div>
                <ThunderboltOutlined className="onboarding-step-icon" />
                <Text strong>Process</Text>
                <Text type="secondary" style={{ fontSize: 12, marginTop: 4 }}>
                  OCR extracts text automatically
                </Text>
              </div>
              <div className="onboarding-step">
                <div className="onboarding-step-number">3</div>
                <FileSearchOutlined className="onboarding-step-icon" />
                <Text strong>Review</Text>
                <Text type="secondary" style={{ fontSize: 12, marginTop: 4 }}>
                  View and copy extracted text
                </Text>
              </div>
            </div>
            <Button
              type="primary"
              size="large"
              icon={<PlusOutlined />}
              style={{ marginTop: 32 }}
              onClick={() => setUploadModalOpen(true)}
            >
              Upload Your First Document
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {/* ===== Stat Cards ===== */}
          <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
            <Col xs={24} sm={12} lg={6}>
              {loading ? (
                <Card>
                  <Skeleton active paragraph={false} />
                </Card>
              ) : (
                <Card className={clsx("stat-card", "stat-card-blue")} hoverable>
                  <Statistic
                    title="Total Documents"
                    value={stats.total}
                    prefix={<FileTextOutlined style={{ color: "#2F54EB" }} />}
                  />
                </Card>
              )}
            </Col>
            <Col xs={24} sm={12} lg={6}>
              {loading ? (
                <Card>
                  <Skeleton active paragraph={false} />
                </Card>
              ) : (
                <Card
                  className={clsx("stat-card", "stat-card-green")}
                  hoverable
                >
                  <Statistic
                    title="Processed"
                    value={stats.processed}
                    prefix={
                      <CheckCircleOutlined style={{ color: "#52c41a" }} />
                    }
                    suffix={
                      stats.total > 0 ? (
                        <Text type="secondary" style={{ fontSize: 13 }}>
                          / {stats.total}
                        </Text>
                      ) : null
                    }
                  />
                </Card>
              )}
            </Col>
            <Col xs={24} sm={12} lg={6}>
              {loading ? (
                <Card>
                  <Skeleton active paragraph={false} />
                </Card>
              ) : (
                <Card
                  className={clsx("stat-card", "stat-card-orange")}
                  hoverable
                >
                  <Statistic
                    title="Pending"
                    value={stats.pending}
                    prefix={
                      <ClockCircleOutlined style={{ color: "#faad14" }} />
                    }
                  />
                </Card>
              )}
            </Col>
            <Col xs={24} sm={12} lg={6}>
              {loading ? (
                <Card>
                  <Skeleton active paragraph={false} />
                </Card>
              ) : (
                <Card
                  className={clsx("stat-card", "stat-card-purple")}
                  hoverable
                >
                  <Statistic
                    title="This Week"
                    value={stats.thisWeek}
                    prefix={<UploadOutlined style={{ color: "#722ed1" }} />}
                  />
                </Card>
              )}
            </Col>
          </Row>

          {/* ===== Quick Actions ===== */}
          <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
            {[
              {
                icon: <UploadOutlined style={{ color: "#2F54EB" }} />,
                title: "Upload",
                desc: "Add new documents",
                action: () => setUploadModalOpen(true),
              },
              {
                icon: <FileTextOutlined style={{ color: "#52c41a" }} />,
                title: "Documents",
                desc: "Browse all files",
                path: "/documents",
              },
              {
                icon: <FileSearchOutlined style={{ color: "#722ed1" }} />,
                title: "Recent",
                desc: "Last viewed docs",
                action: () => {
                  if (recentDocs.length > 0) {
                    navigate(`/viewer/${recentDocs[0].id}`);
                  }
                },
              },
            ].map((item) => (
              <Col xs={24} sm={8} key={item.title}>
                <Card
                  className="quick-action-card"
                  hoverable
                  onClick={() =>
                    item.path ? navigate(item.path) : item.action?.()
                  }
                >
                  <span className="quick-action-icon">{item.icon}</span>
                  <Text strong>{item.title}</Text>
                  <br />
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {item.desc}
                  </Text>
                </Card>
              </Col>
            ))}
          </Row>

          {/* ===== Main Content: Recent Docs + Processing Sidebar ===== */}
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={16}>
              <Card
                title="Recent Documents"
                extra={
                  <Button type="link" onClick={() => navigate("/documents")}>
                    View All
                  </Button>
                }
              >
                {loading ? (
                  <Skeleton active paragraph={{ rows: 5 }} />
                ) : recentDocs.length > 0 ? (
                  <Table
                    dataSource={recentDocs}
                    columns={columns}
                    rowKey="id"
                    pagination={false}
                    size="small"
                    onRow={(record) => ({
                      style: { cursor: "pointer" },
                      onClick: () => navigate(`/viewer/${record.id}`),
                    })}
                  />
                ) : (
                  <div style={{ textAlign: "center", padding: 32 }}>
                    <Text type="secondary">No recent documents</Text>
                  </div>
                )}
              </Card>
            </Col>

            <Col xs={24} lg={8}>
              <Card title="Processing Overview">
                {loading ? (
                  <Skeleton active paragraph={{ rows: 3 }} />
                ) : (
                  <>
                    {/* OCR Success Rate - Circle Progress */}
                    <div style={{ textAlign: "center", marginBottom: 20 }}>
                      <Progress
                        type="circle"
                        percent={stats.successRate}
                        size={100}
                        strokeColor={{
                          "0%": "#2F54EB",
                          "100%": "#52c41a",
                        }}
                        format={(pct) => (
                          <div>
                            <div style={{ fontSize: 20, fontWeight: 600 }}>
                              {pct}%
                            </div>
                            <div style={{ fontSize: 11, color: "#999" }}>
                              Success
                            </div>
                          </div>
                        )}
                      />
                      <div style={{ marginTop: 8 }}>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {stats.processed} of {stats.total} documents processed
                          {stats.failed > 0 && (
                            <span style={{ color: "var(--color-error)" }}>
                              {" "}
                              ({stats.failed} failed)
                            </span>
                          )}
                        </Text>
                      </div>
                    </div>

                    {/* Storage - Visual Meter */}
                    <div style={{ marginBottom: 20 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginBottom: 6,
                        }}
                      >
                        <Text style={{ fontSize: 13 }}>Storage Used</Text>
                        <Text strong style={{ fontSize: 13 }}>
                          {stats.storageUsed} MB
                        </Text>
                      </div>
                      <Progress
                        percent={Math.min(
                          (stats.storageUsed / 500) * 100,
                          100,
                        )}
                        showInfo={false}
                        strokeColor={
                          stats.storageUsed > 400
                            ? "#ff4d4f"
                            : stats.storageUsed > 200
                              ? "#faad14"
                              : "#52c41a"
                        }
                        railColor="#f0f0f0"
                        size="small"
                      />
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        of ~500 MB local storage
                      </Text>
                    </div>

                    {/* Documents by Type - Colored Tags */}
                    <div>
                      <Text
                        style={{
                          fontSize: 13,
                          display: "block",
                          marginBottom: 10,
                        }}
                      >
                        Documents by Type
                      </Text>
                      <div
                        style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
                      >
                        {stats.byType.length > 0 ? (
                          stats.byType.map((item) => {
                            const config = FILE_TYPE_CONFIG[item.type] || {
                              icon: <FileTextOutlined />,
                              color: "#666",
                              label: item.type.toUpperCase(),
                              tagClass: "",
                            };
                            return (
                              <Tag
                                key={item.type}
                                className={config.tagClass}
                                icon={config.icon}
                                style={{ padding: "4px 10px", fontSize: 13 }}
                              >
                                {config.label} ({item.count})
                              </Tag>
                            );
                          })
                        ) : (
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            No documents yet
                          </Text>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </Card>
            </Col>
          </Row>
        </>
      )}

      {/* ===== Upload Modal ===== */}
      <Modal
        title="Upload Documents"
        open={uploadModalOpen}
        onCancel={() => {
          setUploadModalOpen(false);
          setUploadFiles([]);
        }}
        footer={
          uploadFiles.some((f) => f.status === "done") ? (
            <Space>
              <Button onClick={() => { setUploadModalOpen(false); setUploadFiles([]); }}>
                Close
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  const lastDone = uploadFiles.findLast((f) => f.status === "done");
                  if (lastDone?.docId) navigate(`/viewer/${lastDone.docId}`);
                  setUploadModalOpen(false);
                  setUploadFiles([]);
                }}
              >
                View Last Upload
              </Button>
            </Space>
          ) : null
        }
        width={560}
        destroyOnHidden
      >
        <Upload.Dragger
          name="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.docx,.doc,.xlsx,.xls"
          fileList={[]}
          showUploadList={false}
          beforeUpload={(file) => {
            const isValidType = /\.(pdf|png|jpg|jpeg|tiff?|docx?|xlsx?)$/i.test(file.name);
            if (!isValidType) {
              message.error(`${file.name} is not a supported file type`);
              return Upload.LIST_IGNORE;
            }
            const isLt50M = file.size / 1024 / 1024 < 50;
            if (!isLt50M) {
              message.error("File must be smaller than 50MB");
              return Upload.LIST_IGNORE;
            }
            return false;
          }}
          onChange={(info) => {
            if (info.file.status === undefined) {
              processFile(info.file);
            }
          }}
          style={{ marginBottom: uploadFiles.length > 0 ? 16 : 0 }}
        >
          <p style={{ fontSize: 40, color: "#2F54EB", marginBottom: 8 }}>
            <InboxOutlined />
          </p>
          <p style={{ fontSize: 15, fontWeight: 500 }}>
            Click or drag files here to upload
          </p>
          <p style={{ color: "#999", fontSize: 13 }}>
            PDF, Images, Word, Excel - Max 50MB per file
          </p>
        </Upload.Dragger>

        {uploadFiles.length > 0 && (
          <List
            size="small"
            dataSource={uploadFiles}
            renderItem={(file) => (
              <List.Item
                extra={
                  file.status === "done" ? (
                    <Button
                      type="link"
                      size="small"
                      icon={<EyeOutlined />}
                      onClick={() => {
                        navigate(`/viewer/${file.docId}`);
                        setUploadModalOpen(false);
                        setUploadFiles([]);
                      }}
                    >
                      View
                    </Button>
                  ) : null
                }
              >
                <List.Item.Meta
                  avatar={
                    file.status === "uploading" ? (
                      <LoadingOutlined spin style={{ fontSize: 18, color: "#2F54EB" }} />
                    ) : file.status === "done" ? (
                      <CheckCircleOutlined style={{ fontSize: 18, color: "#52c41a" }} />
                    ) : (
                      <CloseCircleOutlined style={{ fontSize: 18, color: "#ff4d4f" }} />
                    )
                  }
                  title={
                    <Text ellipsis style={{ maxWidth: 300 }}>
                      {file.name}
                    </Text>
                  }
                  description={
                    file.status === "uploading" ? (
                      <Progress percent={file.percent} size="small" />
                    ) : file.status === "done" ? (
                      <Text type="success" style={{ fontSize: 12 }}>Completed</Text>
                    ) : (
                      <Text type="danger" style={{ fontSize: 12 }}>Failed</Text>
                    )
                  }
                />
              </List.Item>
            )}
          />
        )}
      </Modal>
    </div>
  );
}
