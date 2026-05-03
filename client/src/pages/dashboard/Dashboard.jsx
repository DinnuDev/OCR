import {
  ApartmentOutlined,
  ApiOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DashboardOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  InboxOutlined,
  LineChartOutlined,
  LoadingOutlined,
  PlusOutlined,
  ReloadOutlined,
  SettingOutlined,
  ThunderboltOutlined,
  UploadOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Checkbox,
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
  Statistic,
  Switch,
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
import { useAuth } from "../../contexts/AuthContext";
import {
  checkHealth,
  getDocumentStats,
  getRecentDocuments,
  uploadDocument,
} from "../../services/documentService";
import { getUserPreferences, setUserPreferences } from "../../services/authService";
import { FILE_TYPE_CONFIG, STAT_CARDS } from "../../constants/ui";
import EngineStatusCard from "./EngineStatusCard";
import OnboardingEmpty from "./OnboardingEmpty";
import "./Dashboard.css";

dayjs.extend(relativeTime);

const { Title, Text } = Typography;

const DEFAULT_WIDGETS = {
  stats: { id: 'stats', name: 'Statistics Cards', enabled: true, order: 1 },
  recentDocs: { id: 'recentDocs', name: 'Recent Documents', enabled: true, order: 2 },
  engineStatus: { id: 'engineStatus', name: 'Engine Status', enabled: true, order: 3 },
  processingOverview: { id: 'processingOverview', name: 'Processing Overview', enabled: true, order: 4 },
  activityTimeline: { id: 'activityTimeline', name: 'Recent Activity', enabled: true, order: 5 },
  documentTypes: { id: 'documentTypes', name: 'Document Types Breakdown', enabled: true, order: 6 },
  weeklyTrend: { id: 'weeklyTrend', name: 'Weekly Trend', enabled: true, order: 7 },
  quickActions: { id: 'quickActions', name: 'Quick Actions', enabled: true, order: 8 },
};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user: _user, token } = useAuth();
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
  const [customizeModalOpen, setCustomizeModalOpen] = useState(false);
  const [widgets, setWidgets] = useState(DEFAULT_WIDGETS);
  const [_widgetsLoaded, setWidgetsLoaded] = useState(false);
  const [tempWidgets, setTempWidgets] = useState(DEFAULT_WIDGETS);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  // Load widget preferences from database
  useEffect(() => {
    const loadWidgetPreferences = async () => {
      try {
        if (!token) {
          setWidgetsLoaded(true);
          return;
        }
        const prefs = await getUserPreferences(token);
        console.log('Loaded preferences:', prefs);
        if (prefs.dashboard_widgets) {
          console.log('Setting widgets from DB:', prefs.dashboard_widgets);
          setWidgets(prefs.dashboard_widgets);
          setTempWidgets(prefs.dashboard_widgets);
        }
      } catch (error) {
        console.error('Failed to load widget preferences:', error);
      } finally {
        setWidgetsLoaded(true);
      }
    };
    loadWidgetPreferences();
  }, [token]);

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

  const toggleWidget = useCallback((widgetId) => {
    setTempWidgets((prev) => ({
      ...prev,
      [widgetId]: { ...prev[widgetId], enabled: !prev[widgetId].enabled },
    }));
  }, []);

  const resetWidgets = useCallback(() => {
    setTempWidgets(DEFAULT_WIDGETS);
  }, []);

  const saveWidgetPreferences = useCallback(async () => {
    if (!token) {
      message.error('Not authenticated. Please login again.');
      return;
    }
    
    setWidgets(tempWidgets);
    
    // Save to database
    try {
      console.log('Saving widget preferences:', tempWidgets);
      const result = await setUserPreferences(token, { dashboard_widgets: tempWidgets });
      console.log('Save result:', result);
      message.success('Widget preferences saved');
      setCustomizeModalOpen(false);
    } catch (error) {
      console.error('Failed to save widget preferences:', error);
      message.error(`Failed to save widget preferences: ${error.message}`);
    }
  }, [tempWidgets, token]);

  const openCustomizeModal = useCallback(() => {
    setTempWidgets(widgets);
    setCustomizeModalOpen(true);
  }, [widgets]);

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
                <span className={`health-dot ${isOnline ? "online" : healthStatus === null ? "checking" : "offline"} u-m-0`} />
                <ApiOutlined className="u-fs-11" />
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
            <Button size="large" icon={<SettingOutlined />} className="dash-hero-btn-ghost" onClick={openCustomizeModal} title="Customize Dashboard">Customize</Button>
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
          {/* Statistics Cards */}
          {widgets.stats?.enabled && (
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
          )}

          {/* Responsive Widget Grid */}
          <div className="dashboard-widgets-grid">
            {/* Recent Documents Widget - Full width or 2/3 on large screens */}
            {widgets.recentDocs?.enabled && (
              <div className="dashboard-widget dashboard-widget-large">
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
                                    {cfg.label && <Tag className={`${cfg.tagClass} u-m-0`}>{cfg.label}</Tag>}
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
              </div>
            )}

            {/* Activity Timeline Widget */}
            {widgets.activityTimeline?.enabled && (
              <div className="dashboard-widget dashboard-widget-medium">
                <Card
                  title={<Space><ClockCircleOutlined className="u-c-52c41a" /><span>Recent Activity</span></Space>}
                  size="small"
                >
                  {loading ? <Skeleton active paragraph={{ rows: 4 }} /> : (
                    <List
                      size="small"
                      dataSource={recentDocs.slice(0, 5)}
                      renderItem={(doc) => (
                        <List.Item className="activity-timeline-item">
                          <List.Item.Meta
                            avatar={
                              <div className={`activity-icon ${doc.status === 'completed' ? 'success' : doc.status === 'failed' ? 'error' : 'processing'}`}>
                                {doc.status === 'completed' ? <CheckCircleOutlined /> : doc.status === 'failed' ? <CloseCircleOutlined /> : <LoadingOutlined spin />}
                              </div>
                            }
                            title={<Text ellipsis style={{ maxWidth: '100%' }}>{doc.name}</Text>}
                            description={
                              <Text type="secondary" className="u-fs-11">
                                {doc.status === 'completed' ? 'Processed' : doc.status === 'failed' ? 'Failed' : 'Processing'} · {dayjs(doc.uploadedAt).fromNow()}
                              </Text>
                            }
                          />
                        </List.Item>
                      )}
                    />
                  )}
                </Card>
              </div>
            )}

            {/* Engine Status Widget */}
            {widgets.engineStatus?.enabled && (
              <div className="dashboard-widget dashboard-widget-medium">
                <EngineStatusCard healthStatus={healthStatus} loading={loading} />
              </div>
            )}

            {/* Processing Overview Widget */}
            {widgets.processingOverview?.enabled && (
              <div className="dashboard-widget dashboard-widget-medium">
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
                                <Tag key={item.type} className={`${cfg.tagClass} u-ui-42`} icon={cfg.icon}>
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
              </div>
            )}

            {/* Document Types Breakdown Widget */}
            {widgets.documentTypes?.enabled && (
              <div className="dashboard-widget dashboard-widget-medium">
                <Card
                  title={<Space><BarChartOutlined className="u-c-fa8c16" /><span>Document Types</span></Space>}
                  size="small"
                >
                  {loading ? <Skeleton active paragraph={{ rows: 4 }} /> : stats.byType.length > 0 ? (
                    <div className="doc-types-breakdown">
                      {stats.byType.map((item) => {
                        const cfg = FILE_TYPE_CONFIG[item.type] || { icon: <FileTextOutlined />, color: "#666", label: item.type.toUpperCase() };
                        const percentage = ((item.count / stats.total) * 100).toFixed(1);
                        return (
                          <div key={item.type} className="doc-type-item">
                            <div className="doc-type-header">
                              <Space>
                                <span style={{ color: cfg.color, fontSize: 18 }}>{cfg.icon}</span>
                                <Text strong>{cfg.label}</Text>
                              </Space>
                              <Text type="secondary">{item.count}</Text>
                            </div>
                            <Progress percent={parseFloat(percentage)} size="small" showInfo={false} strokeColor={cfg.color} />
                            <Text type="secondary" className="u-fs-11">{percentage}% of total</Text>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No data yet" />
                  )}
                </Card>
              </div>
            )}

            {/* Weekly Trend Widget */}
            {widgets.weeklyTrend?.enabled && (
              <div className="dashboard-widget dashboard-widget-medium">
                <Card
                  title={<Space><LineChartOutlined className="u-c-1890ff" /><span>This Week</span></Space>}
                  size="small"
                >
                  {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : (
                    <div className="weekly-stats">
                      <Statistic
                        title="Documents This Week"
                        value={stats.thisWeek}
                        prefix={<UploadOutlined />}
                        valueStyle={{ color: '#3f8600' }}
                      />
                      <Divider />
                      <div className="weekly-info">
                        <div className="weekly-info-item">
                          <Text type="secondary">Average per day</Text>
                          <Text strong>{(stats.thisWeek / 7).toFixed(1)}</Text>
                        </div>
                        <div className="weekly-info-item">
                          <Text type="secondary">Total all time</Text>
                          <Text strong>{stats.total}</Text>
                        </div>
                      </div>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {/* Quick Actions Widget */}
            {widgets.quickActions?.enabled && (
              <div className="dashboard-widget dashboard-widget-medium">
                <Card
                  title={<Space><ThunderboltOutlined className="u-c-13c2c2" /><span>Quick Actions</span></Space>}
                  size="small"
                >
                  <div className="quick-actions-grid">
                    <Button
                      type="primary"
                      icon={<UploadOutlined />}
                      onClick={() => setUploadModalOpen(true)}
                      block
                    >
                      Upload Document
                    </Button>
                    <Button
                      icon={<FileTextOutlined />}
                      onClick={() => navigate("/documents")}
                      block
                    >
                      View Library
                    </Button>
                    <Button
                      icon={<ApartmentOutlined />}
                      onClick={() => navigate("/schemas")}
                      block
                    >
                      Manage Schemas
                    </Button>
                    <Button
                      icon={<FileSearchOutlined />}
                      onClick={() => navigate("/rules")}
                      block
                    >
                      View Rules
                    </Button>
                  </div>
                </Card>
              </div>
            )}
          </div>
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
          <p className="u-ui-39">PDF, Images, Word, Excel &mdash; Max 50 MB per file</p>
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

      {/* Widget Customization Modal */}
      <Modal
        title={<Space><DashboardOutlined />Customize Dashboard</Space>}
        open={customizeModalOpen}
        onCancel={() => setCustomizeModalOpen(false)}
        footer={[
          <Button key="reset" onClick={resetWidgets}>Reset to Default</Button>,
          <Button key="cancel" onClick={() => setCustomizeModalOpen(false)}>Cancel</Button>,
          <Button key="save" type="primary" onClick={saveWidgetPreferences}>Done</Button>,
        ]}
        width={600}
      >
        <Alert
          message="Select which widgets to display on your dashboard. Click Done to save changes."
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
        />
        <div className="dash-widget-selection">
          <div className="dash-widget-toolbar">
            <Text type="secondary" style={{ fontSize: 12 }}>
              {Object.values(tempWidgets).filter(w => w.enabled).length} / {Object.values(tempWidgets).length} widgets selected
            </Text>
            <button
              type="button"
              className="dash-widget-selectall"
              onClick={() => {
                const allEnabled = Object.values(tempWidgets).every(w => w.enabled);
                setTempWidgets(prev => {
                  const updated = {};
                  Object.keys(prev).forEach(key => {
                    updated[key] = { ...prev[key], enabled: !allEnabled };
                  });
                  return updated;
                });
              }}
            >
              {Object.values(tempWidgets).every(w => w.enabled) ? 'Deselect all' : 'Select all'}
            </button>
          </div>
          <div className="dash-widget-grid">
            {Object.values(tempWidgets).sort((a, b) => a.order - b.order).map((widget) => (
              <button
                key={widget.id}
                type="button"
                className={`dash-widget-card${widget.enabled ? ' checked' : ''}`}
                onClick={() => toggleWidget(widget.id)}
                aria-pressed={widget.enabled}
              >
                <span className="dash-widget-card-icon">
                  {widget.id === 'stats' && <DashboardOutlined />}
                  {widget.id === 'recentDocs' && <FileTextOutlined />}
                  {widget.id === 'engineStatus' && <ApiOutlined />}
                  {widget.id === 'processingOverview' && <ThunderboltOutlined />}
                  {widget.id === 'activityTimeline' && <ClockCircleOutlined />}
                  {widget.id === 'documentTypes' && <BarChartOutlined />}
                  {widget.id === 'weeklyTrend' && <LineChartOutlined />}
                  {widget.id === 'quickActions' && <ThunderboltOutlined />}
                </span>
                <span className="dash-widget-card-label">{widget.name}</span>
                {widget.enabled && <CheckCircleOutlined className="dash-widget-card-check" />}
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
