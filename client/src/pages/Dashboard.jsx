import {
  ApartmentOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FileWordOutlined,
  GlobalOutlined,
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
  Divider,
  Empty,
  List,
  message,
  Modal,
  Progress,
  Row,
  Skeleton,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from "antd";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  checkHealth,
  getDocumentStats,
  getRecentDocuments,
  uploadDocument,
} from "../services/documentService";
import "./Dashboard.css";

dayjs.extend(relativeTime);

const { Title, Text } = Typography;

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const FILE_TYPE_CONFIG = {
  pdf:  { icon: <FilePdfOutlined />,   color: "#ff4d4f", label: "PDF",  tagClass: "file-tag-pdf"   },
  png:  { icon: <FileImageOutlined />, color: "#13c2c2", label: "PNG",  tagClass: "file-tag-image" },
  jpg:  { icon: <FileImageOutlined />, color: "#13c2c2", label: "JPG",  tagClass: "file-tag-image" },
  jpeg: { icon: <FileImageOutlined />, color: "#13c2c2", label: "JPEG", tagClass: "file-tag-image" },
  tiff: { icon: <FileImageOutlined />, color: "#722ed1", label: "TIFF", tagClass: "file-tag-image" },
  tif:  { icon: <FileImageOutlined />, color: "#722ed1", label: "TIF",  tagClass: "file-tag-image" },
  docx: { icon: <FileWordOutlined />,  color: "#1890ff", label: "DOCX", tagClass: "file-tag-doc"   },
  doc:  { icon: <FileWordOutlined />,  color: "#1890ff", label: "DOC",  tagClass: "file-tag-doc"   },
  xlsx: { icon: <FileExcelOutlined />, color: "#52c41a", label: "XLSX", tagClass: "file-tag-excel" },
  xls:  { icon: <FileExcelOutlined />, color: "#52c41a", label: "XLS",  tagClass: "file-tag-excel" },
};

const STAT_CARDS = [
  { key: "total",     label: "Total Documents", icon: FileTextOutlined,    accent: "#2F54EB", cls: "stat-card-blue",   bg: "rgba(47,84,235,0.12)"  },
  { key: "processed", label: "Processed",       icon: CheckCircleOutlined, accent: "#52c41a", cls: "stat-card-green",  bg: "rgba(82,196,26,0.12)"  },
  { key: "pending",   label: "In Queue",         icon: ClockCircleOutlined, accent: "#faad14", cls: "stat-card-orange", bg: "rgba(250,173,20,0.12)" },
  { key: "thisWeek",  label: "This Week",        icon: UploadOutlined,      accent: "#722ed1", cls: "stat-card-purple", bg: "rgba(114,46,209,0.12)" },
];

function OnboardingEmpty({ onUpload }) {
  return (
    <Card className="dash-onboarding-card">
      <div className="dash-onboarding-inner">
        <div className="dash-onboarding-icon"><RocketOutlined /></div>
        <Title level={4} className="u-mb-8">Get started with OCR Document System</Title>
        <Text type="secondary" className="u-ui-51">
          Upload PDFs, images, or Office files and extract text instantly using Optical Character Recognition.
        </Text>
        <div className="dash-steps-row">
          {[
            { num: 1, icon: <UploadOutlined />,      title: "Upload",  desc: "Drag and drop your documents"  },
            { num: 2, icon: <ThunderboltOutlined />, title: "Process", desc: "OCR extracts text automatically" },
            { num: 3, icon: <FileSearchOutlined />,  title: "Review",  desc: "View and copy extracted text"   },
          ].map((step) => (
            <div key={step.num} className="dash-step">
              <div className="dash-step-num">{step.num}</div>
              <div className="dash-step-icon">{step.icon}</div>
              <Text strong className="u-d-block">{step.title}</Text>
              <Text type="secondary" className="u-fs-12">{step.desc}</Text>
            </div>
          ))}
        </div>
        <Button type="primary" size="large" icon={<PlusOutlined />} className="u-mt-36" onClick={onUpload}>
          Upload Your First Document
        </Button>
      </div>
    </Card>
  );
}

function EngineStatusCard({ healthStatus, loading }) {
  const isOnline = healthStatus?.status === "healthy";
  const tesseract = healthStatus?.tesseract;
  const langs = tesseract?.languages || [];

  return (
    <Card
      className="dash-engine-card"
      title={<Space size={8}><CloudServerOutlined className="u-c-2F54EB" /><span>OCR Engine</span></Space>}
      size="small"
    >
      {loading ? <Skeleton active paragraph={{ rows: 4 }} /> : (
        <div className="engine-rows">
          <div className="engine-row">
            <span className="engine-row-label">Server</span>
            <span className={`engine-row-val engine-row-${isOnline ? "ok" : "err"}`}>
              <span className={`health-dot ${isOnline ? "online" : "offline"}`} className="u-mr-5" />
              {healthStatus === null ? "Checking\u2026" : isOnline ? "Online" : "Offline"}
            </span>
          </div>
          <div className="engine-row">
            <span className="engine-row-label"><CodeOutlined className="u-mr-4" />Tesseract</span>
            {tesseract?.installed
              ? <Tag color="success" className="u-mr-0">Installed</Tag>
              : <Tag color="error" className="u-mr-0">Not Found</Tag>}
          </div>
          <div className="engine-row engine-row-langs">
            <span className="engine-row-label"><GlobalOutlined className="u-mr-4" />Languages</span>
            <div className="engine-langs-wrap">
              {langs.length === 0 ? (
                <Text type="secondary" className="u-fs-12">None</Text>
              ) : (
                <>
                  {langs.slice(0, 5).map((l) => (
                    <Tag key={l} className="u-ui-50">{l}</Tag>
                  ))}
                  {langs.length > 5 && (
                    <Tooltip title={langs.slice(5).join(", ")}>
                      <Tag className="u-ui-49">+{langs.length - 5}</Tag>
                    </Tooltip>
                  )}
                </>
              )}
            </div>
          </div>
          {healthStatus?.directories && (
            <div className="engine-row">
              <span className="engine-row-label"><DatabaseOutlined className="u-mr-4" />Storage</span>
              <Space size={4}>
                <Tag color={healthStatus.directories.uploads ? "success" : "error"} className="u-mr-0">Uploads</Tag>
                <Tag color={healthStatus.directories.results ? "success" : "error"} className="u-mr-0">Results</Tag>
              </Space>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [stats, setStats] = useState({
    total: 0, processed: 0, pending: 0, failed: 0,
    thisWeek: 0, successRate: 0, storageUsed: 0, byType: [],
  });
  const [recentDocs, setRecentDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [healthStatus, setHealthStatus] = useState(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState([]);
  const [lastRefreshed, setLastRefreshed] = useState(null);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsData, recentData, health] = await Promise.all([
        getDocumentStats(),
        getRecentDocuments(8),
        checkHealth(),
      ]);
      setStats(statsData);
      setRecentDocs(recentData);
      setHealthStatus(health);
      setLastRefreshed(new Date());
    } catch {
      setHealthStatus({ status: "offline", tesseract: { installed: false } });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 30000);
    return () => clearInterval(interval);
  }, [loadData]);

  const processFile = useCallback(
    async (file) => {
      const uid = file.uid || `${Date.now()}-${Math.random()}`;
      setUploadFiles((prev) => [...prev, { uid, name: file.name, size: file.size, status: "uploading", percent: 0 }]);
      try {
        const result = await uploadDocument(file, (percent) => {
          setUploadFiles((prev) => prev.map((f) => (f.uid === uid ? { ...f, percent } : f)));
        });
        setUploadFiles((prev) =>
          prev.map((f) => (f.uid === uid ? { ...f, status: "done", percent: 100, docId: result.id } : f))
        );
        message.success(`${file.name} uploaded successfully`);
        loadData();
      } catch (error) {
        setUploadFiles((prev) =>
          prev.map((f) => (f.uid === uid ? { ...f, status: "error", percent: 0 } : f))
        );
        message.error(`${file.name} failed: ${error.message}`);
      }
    },
    [loadData]
  );

  const isOnline = healthStatus?.status === "healthy";
  const isEmpty = !loading && stats.total === 0;

  const healthIssues = useMemo(() => {
    const issues = [];
    if (!healthStatus) return issues;
    if (healthStatus.status === "offline") {
      issues.push({ type: "error", msg: "OCR server is offline. Start the backend server to enable uploads and processing." });
    } else {
      if (!healthStatus.tesseract?.installed) {
        issues.push({ type: "error", msg: "Tesseract OCR is not installed. OCR processing will not work." });
      }
      if (healthStatus.tesseract?.installed && healthStatus.tesseract?.languages?.length === 0) {
        issues.push({ type: "warning", msg: "No OCR language packs found. Install at least one (e.g. eng)." });
      }
      if (healthStatus.directories && !healthStatus.directories.uploads) {
        issues.push({ type: "warning", msg: "Upload directory is missing on the server." });
      }
      if (healthStatus.directories && !healthStatus.directories.results) {
        issues.push({ type: "warning", msg: "Results directory is missing on the server." });
      }
    }
    return issues;
  }, [healthStatus]);

  const columns = [
    {
      title: "Document", dataIndex: "name", key: "name",
      render: (text, record) => {
        const cfg = FILE_TYPE_CONFIG[record.type] || { icon: <FileTextOutlined />, color: "#666" };
        return (
          <Space size={10}>
            <span className="doc-table-icon" style={{ color: cfg.color }}>{cfg.icon}</span>
            <div>
              <Text strong className="u-doc-table-icon">{text}</Text>
              <Text type="secondary" className="u-fs-11">{record.size}</Text>
            </div>
          </Space>
        );
      },
    },
    {
      title: "Type", dataIndex: "type", key: "type", width: 80,
      render: (type) => {
        const cfg = FILE_TYPE_CONFIG[type];
        return cfg ? <Tag className={cfg.tagClass}>{cfg.label}</Tag> : <Tag>{type?.toUpperCase()}</Tag>;
      },
    },
    {
      title: "Status", dataIndex: "status", key: "status", width: 120,
      render: (status) => (
        <Tag
          icon={status === "completed" ? <CheckCircleOutlined /> : status === "failed" ? <CloseCircleOutlined /> : <ClockCircleOutlined />}
          color={status === "completed" ? "success" : status === "failed" ? "error" : "warning"}
        >
          {status.charAt(0).toUpperCase() + status.slice(1)}
        </Tag>
      ),
    },
    {
      title: "Uploaded", dataIndex: "uploadedAt", key: "uploadedAt", width: 130,
      render: (date) => (
        <Tooltip title={dayjs(date).format("YYYY-MM-DD HH:mm")}>
          <Text type="secondary" className="u-fs-13">{dayjs(date).fromNow()}</Text>
        </Tooltip>
      ),
    },
    {
      title: "", key: "action", width: 50,
      render: (_, record) => (
        <Button type="text" size="small" icon={<EyeOutlined />}
          onClick={(e) => { e.stopPropagation(); navigate(`/viewer/${record.id}`); }} />
      ),
    },
  ];

  return (
    <div className="dashboard-page">

      <div className="dash-hero">
        <div className="dash-hero-orb dash-hero-orb-1" />
        <div className="dash-hero-orb dash-hero-orb-2" />
        <div className="dash-hero-orb dash-hero-orb-3" />
        <div className="dash-hero-body">
          <div className="dash-hero-left">
            <div className="dash-hero-pills">
              <span className={`dash-status-pill ${isOnline ? "online" : healthStatus === null ? "checking" : "offline"}`}>
                <span className={`health-dot ${isOnline ? "online" : healthStatus === null ? "checking" : "offline"}`} className="u-m-0" />
                <CloudServerOutlined className="u-fs-11" />
                {healthStatus === null ? "Checking\u2026" : isOnline ? "Engine Online" : "Engine Offline"}
              </span>
              {isOnline && healthStatus?.tesseract?.installed && (
                <span className="dash-status-pill online dim">
                  <ThunderboltOutlined className="u-fs-11" />Tesseract Ready
                </span>
              )}
            </div>
            <h2 className="dash-hero-greeting">{getGreeting()}</h2>
            <p className="dash-hero-subtitle">
              {isEmpty
                ? "Start by uploading your first document for OCR processing."
                : `${stats.total} document${stats.total !== 1 ? "s" : ""} in library\u00a0\u00b7\u00a0${stats.processed} processed\u00a0\u00b7\u00a0${stats.pending > 0 ? `${stats.pending} pending` : "All caught up"}`}
            </p>
            {lastRefreshed && (
              <p className="dash-hero-meta">
                Updated {dayjs(lastRefreshed).fromNow()}
                {stats.failed > 0 && <span className="dash-hero-failed-badge"><ExclamationCircleOutlined /> {stats.failed} failed</span>}
              </p>
            )}
          </div>
          <div className="dash-hero-cta">
            <Button type="primary" size="large" icon={<UploadOutlined />} className="dash-hero-btn-primary" onClick={() => setUploadModalOpen(true)}>Upload</Button>
            <Button size="large" icon={<FileTextOutlined />} className="dash-hero-btn-ghost" onClick={() => navigate("/documents")}>Library</Button>
            <Button size="large" icon={<ApartmentOutlined />} className="dash-hero-btn-ghost" onClick={() => navigate("/schemas")}>Schemas</Button>
            <Button size="large" icon={<ReloadOutlined />} className="dash-hero-btn-ghost" onClick={loadData} loading={loading} title="Refresh" />
          </div>
        </div>
      </div>

      {healthIssues.length > 0 && (
        <div className="u-ui-48">
          {healthIssues.map((issue, i) => (
            <Alert key={i} type={issue.type} message={issue.msg}
              icon={issue.type === "error" ? <ExclamationCircleOutlined /> : <WarningOutlined />}
              showIcon closable banner />
          ))}
        </div>
      )}

      {isEmpty ? (
        <OnboardingEmpty onUpload={() => setUploadModalOpen(true)} />
      ) : (
        <>

          <Row gutter={[16, 16]} className="u-mb-20">
            {STAT_CARDS.map((card) => {
              const Icon = card.icon;
              const value = stats[card.key];
              return (
                <Col xs={24} sm={12} lg={6} key={card.key}>
                  <Card className={`stat-card stat-card-v2 ${card.cls}`} hoverable>
                    {loading ? <Skeleton active paragraph={false} /> : (
                      <div className="stat-card-v2-inner">
                        <div className="stat-icon-wrap" style={{ background: card.bg }}>
                          <Icon className="u-fs-22" style={{ color: card.accent }} />
                        </div>
                        <div className="u-flex-1">
                          <div className="stat-num">{value}</div>
                          <div className="stat-label">{card.label}</div>
                        </div>
                        {card.key === "processed" && stats.total > 0 && (
                          <div className="stat-rate">
                            <Text className="u-stat-rate" style={{ color: card.accent }}>{stats.successRate}%</Text>
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                </Col>
              );
            })}
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={16}>
              <Card
                className="dash-table-card"
                title={<Space><FileSearchOutlined className="u-c-2F54EB" /><span>Recent Documents</span></Space>}
                extra={<Button type="link" size="small" onClick={() => navigate("/documents")}>View All</Button>}
              >
                {loading ? <Skeleton active paragraph={{ rows: 6 }} /> : recentDocs.length > 0 ? (
                  isMobile ? (
                    <List
                      dataSource={recentDocs}
                      rowKey="id"
                      split
                      renderItem={(record) => {
                        const cfg = FILE_TYPE_CONFIG[record.type] || { icon: <FileTextOutlined />, color: "#666" };
                        return (
                          <List.Item
                            className="dash-recent-list-item"
                            onClick={() => navigate(`/viewer/${record.id}`)}
                            actions={[
                              <Button key="v" type="text" size="small" icon={<EyeOutlined />}
                                onClick={(e) => { e.stopPropagation(); navigate(`/viewer/${record.id}`); }} />
                            ]}
                          >
                            <List.Item.Meta
                              avatar={<span className="u-fs-22" style={{ color: cfg.color }}>{cfg.icon}</span>}
                              title={<Text strong ellipsis className="u-maxw-100pct">{record.name}</Text>}
                              description={
                                <Space size={4} wrap>
                                  {cfg.label && <Tag className={cfg.tagClass} className="u-m-0">{cfg.label}</Tag>}
                                  <Tag
                                    icon={record.status === 'completed' ? <CheckCircleOutlined /> : record.status === 'failed' ? <CloseCircleOutlined /> : <ClockCircleOutlined />}
                                    color={record.status === 'completed' ? 'success' : record.status === 'failed' ? 'error' : 'warning'}
                                    className="u-m-0"
                                  >
                                    {record.status.charAt(0).toUpperCase() + record.status.slice(1)}
                                  </Tag>
                                  <Text type="secondary" className="u-fs-11">{dayjs(record.uploadedAt).fromNow()}</Text>
                                </Space>
                              }
                            />
                          </List.Item>
                        );
                      }}
                    />
                  ) : (
                  <Table
                    dataSource={recentDocs} columns={columns} rowKey="id"
                    pagination={false} size="small"
                    onRow={(record) => ({
                      className: "doc-table-row",
                      onClick: () => navigate(`/viewer/${record.id}`),
                    })}
                  />
                )
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No documents yet" className="u-p-32px-0" />
              )}
              </Card>
            </Col>

            <Col xs={24} lg={8}>
              <EngineStatusCard healthStatus={healthStatus} loading={loading} />
              <div style={{ height: 16 }} />
              <Card
                title={<Space><ThunderboltOutlined className="u-c-722ed1" /><span>Processing Overview</span></Space>}
                size="small"
              >
                {loading ? <Skeleton active paragraph={{ rows: 5 }} /> : (
                  <>
                    <div className="overview-circle-wrap">
                      <Progress
                        type="circle" percent={stats.successRate} size={88}
                        strokeColor={{ "0%": "#2F54EB", "100%": "#52c41a" }}
                        format={(pct) => (
                          <div className="u-ui-47">
                            <div className="u-ui-46">{pct}%</div>
                            <div className="u-ui-45">Success</div>
                          </div>
                        )}
                      />
                      <div className="u-mt-8">
                        <Text type="secondary" className="u-fs-12">
                          {stats.processed} of {stats.total} processed
                          {stats.failed > 0 && <span className="u-c-ff4d4f"> ({stats.failed} failed)</span>}
                        </Text>
                      </div>
                    </div>
                    <Divider className="u-m-14px-0" />
                    <div className="u-mb-14">
                      <div className="overview-label-row">
                        <Text className="u-fs-13">Storage Used</Text>
                        <Text strong className="u-fs-13">{stats.storageUsed} MB</Text>
                      </div>
                      <Progress
                        percent={Math.min((stats.storageUsed / 500) * 100, 100)} showInfo={false}
                        strokeColor={stats.storageUsed > 400 ? "#ff4d4f" : stats.storageUsed > 200 ? "#faad14" : "#52c41a"}
                        size="small"
                      />
                      <Text type="secondary" className="u-fs-11">of ~500 MB local storage</Text>
                    </div>
                    <Divider className="u-m-14px-0" />
                    <div>
                      <Text style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 8 }}>File Types</Text>
                      <div className="u-ui-43">
                        {stats.byType.length > 0 ? (
                          stats.byType.map((item) => {
                            const cfg = FILE_TYPE_CONFIG[item.type] || { icon: <FileTextOutlined />, color: "#666", label: item.type.toUpperCase(), tagClass: "" };
                            return (
                              <Tag key={item.type} className={cfg.tagClass} icon={cfg.icon} className="u-ui-42">
                                {cfg.label} ({item.count})
                              </Tag>
                            );
                          })
                        ) : (
                          <Text type="secondary" className="u-fs-12">No documents yet</Text>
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

      <Modal
        title="Upload Documents"
        open={uploadModalOpen}
        onCancel={() => { setUploadModalOpen(false); setUploadFiles([]); }}
        footer={uploadFiles.some((f) => f.status === "done") ? (
          <Space>
            <Button onClick={() => { setUploadModalOpen(false); setUploadFiles([]); }}>Close</Button>
            <Button type="primary" onClick={() => {
              const lastDone = uploadFiles.findLast((f) => f.status === "done");
              if (lastDone?.docId) navigate(`/viewer/${lastDone.docId}`);
              setUploadModalOpen(false); setUploadFiles([]);
            }}>View Last Upload</Button>
          </Space>
        ) : null}
        width={560}
        destroyOnHidden
      >
        <Upload.Dragger
          name="file" multiple accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.docx,.doc,.xlsx,.xls"
          fileList={[]} showUploadList={false}
          beforeUpload={(file) => {
            if (!/\.(pdf|png|jpg|jpeg|tiff?|docx?|xlsx?)$/i.test(file.name)) { message.error(`${file.name} is not a supported file type`); return Upload.LIST_IGNORE; }
            if (file.size / 1024 / 1024 > 50) { message.error("File must be smaller than 50MB"); return Upload.LIST_IGNORE; }
            return false;
          }}
          onChange={(info) => { if (info.file.status === undefined) processFile(info.file); }}
          style={{ marginBottom: uploadFiles.length > 0 ? 16 : 0 }}
        >
          <p className="u-ui-41"><InboxOutlined /></p>
          <p className="u-ui-40">Click or drag files here to upload</p>
          <p className="u-ui-39">PDF, Images, Word, Excel \u2014 Max 50 MB per file</p>
        </Upload.Dragger>
        {uploadFiles.length > 0 && (
          <List size="small" dataSource={uploadFiles} renderItem={(file) => (
            <List.Item extra={file.status === "done" ? (
              <Button type="link" size="small" icon={<EyeOutlined />}
                onClick={() => { navigate(`/viewer/${file.docId}`); setUploadModalOpen(false); setUploadFiles([]); }}>View</Button>
            ) : null}>
              <List.Item.Meta
                avatar={file.status === "uploading" ? <LoadingOutlined spin className="u-ui-38" />
                  : file.status === "done" ? <CheckCircleOutlined className="u-ui-37" />
                  : <CloseCircleOutlined className="u-ui-36" />}
                title={<Text ellipsis className="u-maxw-300">{file.name}</Text>}
                description={file.status === "uploading" ? <Progress percent={file.percent} size="small" />
                  : file.status === "done" ? <Text type="success" className="u-fs-12">Completed</Text>
                  : <Text type="danger" className="u-fs-12">Failed</Text>}
              />
            </List.Item>
          )} />
        )}
      </Modal>
    </div>
  );
}
