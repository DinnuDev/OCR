import {
  ApartmentOutlined,
  BarChartOutlined,
  BellOutlined,
  BulbFilled,
  BulbOutlined,
  CameraOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CloudServerOutlined,
  CrownOutlined,
  DashboardOutlined,
  DeleteOutlined,
  DeploymentUnitOutlined,
  EditOutlined,
  ExperimentOutlined,
  ExclamationCircleOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileTextOutlined,
  FileWordOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  RobotOutlined,
  HistoryOutlined,
  SearchOutlined,
  SettingOutlined,
  SyncOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UploadOutlined,
  UserOutlined,
  WarningFilled,
} from "@ant-design/icons";
import { Avatar, Badge, Breadcrumb, Button, Divider, Drawer, Empty, Form, Input, Layout, Menu, message, Modal, Progress, Space, Tag, Tooltip, Typography, Upload } from "antd";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { Component, useCallback, useEffect, useRef, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "../contexts/ThemeContext.jsx";
import { useAuth } from "../contexts/AuthContext.jsx";
import { useRBAC } from "../contexts/RBACContext.jsx";
import { AssistantProvider, useAssistant } from "../contexts/AssistantContext.jsx";
import AssistantPanel from "../components/assistant/AssistantPanel.jsx";
import { checkHealth, getDocuments } from "../services/documentService";
import { clearFinished, removeFile } from "../store/uploadSlice";
import {
  createNotification,
  dismissAllNotifications,
  getNotifications,
  getUserPreferences,
  setUserPreferences,
  updateMyProfile,
  getTenantBranding,
} from "../services/authService";
import SingularitySVG from "../assets/singularity.jsx";
import "./AppLayout.css";

dayjs.extend(relativeTime);
const { Text, Title } = Typography;

// ── Profile edit modal ─────────────────────────────────────────────────────
function ProfileModal({ open, onClose, user, token, refreshUser }) {
  const [form] = Form.useForm();
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      form.resetFields();
      setAvatarPreview(user?.avatar_data || null);
      form.setFieldsValue({ display_name: user?.display_name ?? "" });
    }
  }, [open, user, form]);

  function handleAvatarFile(file) {
    if (file.size > 600_000) { message.error?.("Image too large — max 600KB."); return false; }
    const reader = new FileReader();
    reader.onload = (e) => setAvatarPreview(e.target.result);
    reader.readAsDataURL(file);
    return false;
  }

  async function handleOk() {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    setSaving(true);
    try {
      await updateMyProfile(token, {
        display_name: values.display_name ?? "",
        avatar_data: avatarPreview ?? "",
      });
      await refreshUser();
      onClose();
    } catch (err) {
      const { message: msg } = await import("antd");
      msg.error(err.message || "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  }

  const displayLabel =
    user?.display_name ||
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    user?.username ||
    "";
  const initials =
    (user?.first_name && user?.last_name)
      ? `${user.first_name[0]}${user.last_name[0]}`.toUpperCase()
      : user?.first_name
        ? user.first_name.substring(0, 2).toUpperCase()
        : displayLabel.substring(0, 2).toUpperCase() || "?";
  const PALETTE = ["#1677ff", "#52c41a", "#fa8c16", "#722ed1", "#13c2c2", "#eb2f96"];
  let h = 0;
  for (let i = 0; i < (user?.username || "").length; i++) h = (user.username.charCodeAt(i)) + ((h << 5) - h);
  const bgColor = PALETTE[Math.abs(h) % PALETTE.length];

  return (
    <Modal
      open={open}
      title={
        <div className="modal-title-wrapper">
          <span className="modal-title-icon">
            <EditOutlined />
          </span>
          <span className="modal-title-text">
            Edit Profile
          </span>
        </div>
      }
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={saving}
      okText="Save"
      destroyOnClose
      width={400}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "16px 0 8px" }}>
        <Upload accept="image/*" showUploadList={false} beforeUpload={handleAvatarFile}>
          <Tooltip title="Upload photo">
            <div style={{ position: "relative", display: "inline-block", cursor: "pointer" }}>
              {avatarPreview
                ? <Avatar size={72} src={avatarPreview} />
                : <Avatar size={72} style={{ backgroundColor: bgColor, fontSize: 26, fontWeight: 700 }}>{initials}</Avatar>
              }
              <div style={{
                position: "absolute", inset: 0, borderRadius: "50%", background: "rgba(0,0,0,0.4)",
                display: "flex", alignItems: "center", justifyContent: "center",
                opacity: 0, transition: "opacity 0.2s", color: "#fff", fontSize: 18,
              }}
                className="profile-avatar-overlay"
              >
                <CameraOutlined />
              </div>
            </div>
          </Tooltip>
        </Upload>
        {avatarPreview && (
          <Button size="small" type="text" danger onClick={() => setAvatarPreview(null)}>
            Remove photo
          </Button>
        )}
      </div>
      <Form form={form} layout="vertical">
        <Form.Item name="display_name" label="Display Name" extra="Shown in the sidebar. Falls back to First + Last name, then login ID.">
          <Input prefix={<UserOutlined />} placeholder="Your display name" />
        </Form.Item>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Signed in as <strong>{user?.username}</strong>
        </Text>
      </Form>
    </Modal>
  );
}

function ErrorFallback({ error, onReset }) {
  const navigate = useNavigate();
  const isDev = typeof import.meta !== "undefined" && import.meta.env?.DEV;

  const handleGoHome = () => {
    onReset();
    navigate("/");
  };

  return (
    <div className="app-error-boundary">
      <div className="app-error-card">
        <div className="app-error-icon-wrap">
          <WarningFilled className="app-error-icon" />
        </div>
        <Title level={3} className="app-error-title">Something went wrong</Title>
        <Text type="secondary" className="app-error-message">
          {error?.message || "An unexpected error occurred in this page."}
        </Text>
        {isDev && error?.stack && (
          <details className="app-error-stack">
            <summary>Stack trace</summary>
            <pre>{error.stack}</pre>
          </details>
        )}
        <div className="app-error-actions">
          <Button icon={<ReloadOutlined />} onClick={onReset} size="large">
            Try again
          </Button>
          <Button type="primary" icon={<DashboardOutlined />} onClick={handleGoHome} size="large">
            Go to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error("[AppLayout ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          error={this.state.error}
          onReset={() => this.setState({ hasError: false, error: null })}
        />
      );
    }
    return this.props.children;
  }
}

const { Header, Sider, Content } = Layout;

const ROUTE_ICONS = {
  DashboardOutlined:    <DashboardOutlined />,
  UploadOutlined:       <UploadOutlined />,
  FileTextOutlined:     <FileTextOutlined />,
  ApartmentOutlined:    <ApartmentOutlined />,
  ThunderboltOutlined:  <ThunderboltOutlined />,
  DeploymentUnitOutlined: <DeploymentUnitOutlined />,
  ExperimentOutlined:   <ExperimentOutlined />,
  SettingOutlined:      <SettingOutlined />,
};

const ROUTE_TOOLTIPS = {
  "/":          "Overview & analytics",
  "/upload":    "Upload new documents",
  "/documents": "Browse & manage documents",
  "/schemas":   "Define extraction schemas",
  "/rules":     "Configure business rules",
  "/workflows": "Automate document workflows",
  "/training":  "Train & improve AI models",
  "/admin":     "System administration",
  "/settings":  "System configuration",
  "/accuracy":  "ML accuracy metrics",
};

// Static fallback — replaced by dynamic build from RBAC in AppLayout component
const _staticMenuItems = [
  { key: "/", icon: <DashboardOutlined />, label: "Dashboard" },
  { key: "/upload", icon: <UploadOutlined />, label: "Upload" },
  { key: "/documents", icon: <FileTextOutlined />, label: "Documents" },
  { key: "/schemas", icon: <ApartmentOutlined />, label: "Schema Builder" },
  { key: "/rules", icon: <ThunderboltOutlined />, label: "Rule Engine" },
  { key: "/workflows", icon: <DeploymentUnitOutlined />, label: "Workflows" },
  { key: "/training", icon: <ExperimentOutlined />, label: "Training Studio" },
];

const breadcrumbConfig = {
  "/": { title: "Dashboard", icon: <DashboardOutlined /> },
  "/upload": { title: "Upload", icon: <UploadOutlined /> },
  "/documents": { title: "Documents", icon: <FileTextOutlined /> },
  "/viewer": { title: "Document Viewer", icon: <FileTextOutlined /> },
  "/schemas": { title: "Schema Builder", icon: <ApartmentOutlined /> },
  "/rules":      { title: "Rule Engine",      icon: <ThunderboltOutlined /> },
  "/workflows": { title: "Workflows",          icon: <DeploymentUnitOutlined /> },
  "/accuracy":  { title: "ML Accuracy",        icon: <BarChartOutlined /> },
  "/training":  { title: "Training Studio",     icon: <ExperimentOutlined /> },
  "/admin":     { title: "Admin Panel",        icon: <SettingOutlined /> },
  "/no-access": { title: "Access Denied",      icon: <SettingOutlined /> },
};

function getFileIcon(fileName = "") {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (ext === "pdf") return { icon: <FilePdfOutlined />, color: "#ff4d4f" };
  if (["png", "jpg", "jpeg", "tiff", "tif", "bmp", "gif", "webp"].includes(ext))
    return { icon: <FileImageOutlined />, color: "#13c2c2" };
  if (["docx", "doc", "odt", "rtf"].includes(ext))
    return { icon: <FileWordOutlined />, color: "#1890ff" };
  if (["xlsx", "xls", "ods", "csv"].includes(ext))
    return { icon: <FileExcelOutlined />, color: "#52c41a" };
  if (["pptx", "ppt", "odp"].includes(ext))
    return { icon: <FilePptOutlined />, color: "#fa8c16" };
  if (ext === "txt") return { icon: <FileTextOutlined />, color: "#8c8c8c" };
  return { icon: <FileOutlined />, color: "#8c8c8c" };
}

const STATUS_META = {
  uploading:   { label: "Uploading",   color: "processing", stroke: "#1677ff" },
  processing:  { label: "OCR",         color: "warning",    stroke: "#fa8c16" },
  done:        { label: "Done",        color: "success",    stroke: "#52c41a" },
  error:       { label: "Failed",      color: "error",      stroke: "#ff4d4f" },
  interrupted: { label: "Interrupted", color: "default",    stroke: "#faad14" },
};

const NOTIF_ICON = {
  success: <CheckCircleOutlined style={{ color: "#52c41a" }} />,
  error:   <CloseCircleOutlined style={{ color: "#ff4d4f" }} />,
  warning: <ExclamationCircleOutlined style={{ color: "#faad14" }} />,
  info:    <BellOutlined style={{ color: "#1677ff" }} />,
};

function FloatingActions() {
  const { isDark, toggleTheme } = useTheme();
  const { token, user: _user } = useAuth();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { isOpen: amyOpen, toggle: toggleAmy, messages: amyMessages } = useAssistant();
  const [fabExpanded, setFabExpanded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);
  const [serverDocs, setServerDocs] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [dismissing, setDismissing] = useState(false);
  const [_dismissingNotifId, setDismissingNotifId] = useState(null);
  const prevDocStatuses = useRef({});
  const queue = useSelector((state) => state.upload?.queue ?? []);

  const handleToggleTheme = async () => {
    toggleTheme();
    if (token) {
      try { await setUserPreferences(token, { theme: isDark ? "light" : "dark" }); } catch {
        // Ignore preference save errors
      }
    }
  };

  // Poll server docs + auto-create notifications when a doc becomes "completed"
  useEffect(() => {
    const poll = async () => {
      try {
        const docs = await getDocuments();
        const active = docs.filter((d) => d.status === "processing" || d.status === "pending");
        setServerDocs(active);

        // Detect newly-completed docs and push a notification
        if (token) {
          for (const doc of docs) {
            const prev = prevDocStatuses.current[doc.id];
            if (prev && prev !== "completed" && doc.status === "completed") {
              try {
                await createNotification(token, {
                  title: `"${doc.name}" processed`,
                  message: "OCR completed successfully. Click to view.",
                  type: "success",
                  link_type: "document",
                  link_id: doc.id,
                });
              } catch {
                // Ignore error creating notification
              }
            }
            prevDocStatuses.current[doc.id] = doc.status;
          }
          // Refresh notification list
          const notifs = await getNotifications(token);
          setNotifications(notifs);
        }
      } catch {
        // Ignore polling errors
      }
    };
    poll();
    const interval = setInterval(poll, 5000);
    return () => clearInterval(interval);
  }, [token]);

  // Load notifications on mount / drawer open
  useEffect(() => {
    if (!token) return;
    getNotifications(token).then(setNotifications).catch(() => {});
  }, [token, drawerOpen]);

  const handleDismissAll = async () => {
    if (!token) return;
    setDismissing(true);
    try {
      await dismissAllNotifications(token);
      setNotifications([]);
    } catch {
      // Ignore notification dismissal errors
    } finally {
      setDismissing(false);
    }
  };

  const handleDismissNotif = async (e, notifId) => {
    e.stopPropagation();
    if (!token) return;
    setDismissingNotifId(notifId);
    try {
      // Mark single notification read via read-all (server only supports read-all),
      // then remove it locally for immediate feedback
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      // Fire-and-forget: mark all read on server (lightweight)
      dismissAllNotifications(token).catch(() => {});
    } finally {
      setDismissingNotifId(null);
    }
  };

  const handleNotifClick = (notif, closeDrawer) => {
    if (notif.link_type === "document") {
      navigate(`/viewer/${notif.link_id}`);
      closeDrawer();
    } else if (notif.link_type === "workflow_execution") {
      // link_id = "workflowId:execId"
      const [wfId] = (notif.link_id || "").split(":");
      navigate(`/workflows${wfId ? `?wf=${wfId}` : ""}`);
      closeDrawer();
    } else if (notif.link_type === "upload") {
      navigate("/upload");
      closeDrawer();
    }
  };

  // Separate upload queue
  const activeQueue  = queue.filter((f) => f.status === "uploading" || f.status === "processing" || f.status === "interrupted");
  const finishedQueue = queue.filter((f) => f.status === "done" || f.status === "error").slice(-6);

  // Server docs not already in upload queue
  const queueDocIds = new Set(queue.map((f) => f.documentId).filter(Boolean));
  const orphanServerDocs = serverDocs.filter((d) => !queueDocIds.has(d.id));

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const totalActive = activeQueue.length + orphanServerDocs.length;
  const badgeCount  = totalActive > 0 ? totalActive : (unreadCount > 0 ? unreadCount : 0);
  const isSpinning  = totalActive > 0;

  // Show dot on Amy button when new messages arrived while panel was closed
  const amyHasNew = !amyOpen && amyMessages.length > 1;

  return (
    <>
      <div className="fab-group">
        {/* Sub-actions: visible when speed-dial is expanded */}
        <div className={`fab-sub-actions${fabExpanded ? " fab-expanded" : ""}`}>

          {/* Activity & Notifications */}
          <div className="fab-sub-item">
            <span className="fab-sub-label">Activity &amp; Notifications</span>
            <Badge count={badgeCount} offset={[-4, 4]} color={isSpinning ? "#1677ff" : "#ff4d4f"} overflowCount={99}>
              <Button
                className={`fab-btn fab-activity-btn${isSpinning ? " fab-active" : ""}`}
                shape="circle"
                size="large"
                type={isSpinning ? "primary" : "default"}
                icon={isSpinning ? <SyncOutlined spin /> : <BellOutlined />}
                onClick={() => { setDrawerOpen(true); setFabExpanded(false); }}
              />
            </Badge>
          </div>

          {/* Theme toggle */}
          <div className="fab-sub-item">
            <span className="fab-sub-label">{isDark ? "Light Mode" : "Dark Mode"}</span>
            <Button
              className="fab-btn fab-theme-btn"
              shape="circle"
              size="large"
              icon={isDark ? <BulbFilled /> : <BulbOutlined />}
              onClick={() => { handleToggleTheme(); setFabExpanded(false); }}
            />
          </div>

          {/* Ask Amy */}
          <div className="fab-sub-item">
            <span className="fab-sub-label">Ask Amy</span>
            <button
              className={`fab-btn fab-amy-btn${amyOpen ? " fab-amy-open" : ""}${amyHasNew ? " fab-amy-new" : ""}`}
              onClick={() => { toggleAmy(); setFabExpanded(false); }}
              aria-label={amyOpen ? "Close Ask Amy" : "Ask Amy"}
            >
              <RobotOutlined style={{ fontSize: 17, color: "#fff" }} />
              {amyHasNew && <span className="fab-amy-dot" />}
            </button>
          </div>
        </div>

        {/* Main trigger */}
        <button
          className={`fab-trigger${fabExpanded ? " fab-trigger-open" : ""}`}
          onClick={() => setFabExpanded((p) => !p)}
          aria-label={fabExpanded ? "Close actions" : "Open actions"}
          aria-expanded={fabExpanded}
        >
          <PlusOutlined style={{ fontSize: 18, color: "#fff" }} />
        </button>
      </div>

      <Drawer
        title={
          <Space>
            {isSpinning ? <SyncOutlined spin style={{ color: "#1677ff" }} /> : <BellOutlined />}
            <span>Activity</span>
            {badgeCount > 0 && <Badge count={badgeCount} color={isSpinning ? "#1677ff" : "#ff4d4f"} />}
          </Space>
        }
        placement="right"
        width={isMobile ? "100%" : 400}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        styles={{ body: { padding: "12px 16px" }, header: { padding: "12px 16px" } }}
      >
        {/* ── Active Upload Queue ── */}
        {(activeQueue.length > 0 || finishedQueue.length > 0) && (
          <>
            <div className="act-section-title">
              <span>
                <UploadOutlined /> Uploads
                {activeQueue.length > 0 && <Tag color="processing" style={{ marginLeft: 6 }}>{activeQueue.length} active</Tag>}
              </span>
              {finishedQueue.length > 0 && (
                <Tooltip title="Clear uploads" placement="left">
                  <Button
                    type="text"
                    size="small"
                    icon={<DeleteOutlined />}
                    onClick={() => dispatch(clearFinished())}
                    style={{ marginLeft: 'auto' }}
                  />
                </Tooltip>
              )}
            </div>
            <div className="act-list">
              {[...activeQueue, ...finishedQueue].map((f) => {
                const { icon, color } = getFileIcon(f.name);
                const sm = STATUS_META[f.status] || { label: f.status, color: "default", stroke: "#8c8c8c" };
                const showBar = f.status === "uploading" || f.status === "processing";
                const isClickable = f.status === "done" && f.documentId;
                const isDismissable = f.status === "done" || f.status === "error";
                return (
                  <div
                    key={f.uid}
                    className={`act-item${isClickable ? " act-item-link" : ""}`}
                    onClick={isClickable ? () => { navigate(`/viewer/${f.documentId}`); setDrawerOpen(false); } : undefined}
                  >
                    <div className="act-item-icon" style={{ color, background: `${color}18` }}>{icon}</div>
                    <div className="act-item-body">
                      <div className="act-item-row">
                        <Text strong ellipsis className="act-item-name" title={f.name}>{f.name}</Text>
                        <Space size={4}>
                          <Tag color={sm.color} className="act-item-tag">{sm.label}</Tag>
                          {isDismissable && (
                            <button
                              className="act-dismiss-btn"
                              title="Dismiss"
                              onClick={(e) => { e.stopPropagation(); dispatch(removeFile(f.uid)); }}
                            >×</button>
                          )}
                        </Space>
                      </div>
                      {f.error && <Text type="danger" className="act-item-sub"><ExclamationCircleOutlined /> {f.error}</Text>}
                      {showBar && (
                        <Progress percent={f.percent ?? 0} status="active" size="small" showInfo strokeColor={sm.stroke} className="act-item-progress" />
                      )}
                      {!showBar && !f.error && f.status === "done" && (
                        <Text type="secondary" className="act-item-sub"><CheckCircleOutlined style={{ color: "#52c41a", marginRight: 4 }} />Completed — click to view</Text>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ── Server Processing (orphan docs) ── */}
        {orphanServerDocs.length > 0 && (
          <>
            {(activeQueue.length > 0 || finishedQueue.length > 0) && <Divider style={{ margin: "12px 0" }} />}
            <div className="act-section-title">
              <SyncOutlined spin /> Server Processing
              <Tag color="warning" style={{ marginLeft: 6 }}>{orphanServerDocs.length}</Tag>
            </div>
            <div className="act-list">
              {orphanServerDocs.map((doc) => {
                const { icon, color } = getFileIcon(doc.name);
                return (
                  <div key={doc.id} className="act-item">
                    <div className="act-item-icon" style={{ color, background: `${color}18` }}>{icon}</div>
                    <div className="act-item-body">
                      <div className="act-item-row">
                        <Text strong ellipsis className="act-item-name" title={doc.name}>{doc.name}</Text>
                        <Tag color={doc.status === "processing" ? "processing" : "warning"} className="act-item-tag">{doc.status}</Tag>
                      </div>
                      <Text type="secondary" className="act-item-sub">{dayjs(doc.uploadedAt).fromNow()}</Text>
                      <Progress percent={doc.status === "processing" ? 60 : 15} status="active" size="small" showInfo={false}
                        strokeColor={doc.status === "processing" ? "#1677ff" : "#faad14"} className="act-item-progress" />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ── Notifications ── */}
        {notifications.length > 0 && (
          <>
            {(activeQueue.length > 0 || finishedQueue.length > 0 || orphanServerDocs.length > 0) && <Divider style={{ margin: "12px 0" }} />}
            <div className="act-section-title">
              <span>
                <BellOutlined /> Notifications
                {unreadCount > 0 && <Tag color="red" style={{ marginLeft: 6 }}>{unreadCount} new</Tag>}
              </span>
              <Tooltip title="Dismiss all" placement="left">
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  loading={dismissing}
                  onClick={handleDismissAll}
                  style={{ marginLeft: 'auto' }}
                />
              </Tooltip>
            </div>
            <div className="act-list">
              {notifications.map((n) => {
                const hasLink = n.link_type;
                return (
                  <div
                    key={n.id}
                    className={`act-item${!n.is_read ? " act-item-unread" : ""}${hasLink ? " act-item-link" : ""}`}
                    onClick={hasLink ? () => handleNotifClick(n, () => setDrawerOpen(false)) : undefined}
                  >
                    <div className="act-item-icon" style={{
                      background: n.type === "success" ? "#f6ffed" : n.type === "error" ? "#fff1f0" : n.type === "warning" ? "#fffbe6" : "#e6f4ff",
                    }}>
                      {NOTIF_ICON[n.type] || NOTIF_ICON.info}
                    </div>
                    <div className="act-item-body">
                      <div className="act-item-row">
                        <Text strong className="act-item-name">{n.title}</Text>
                        <Space size={4}>
                          {!n.is_read && <span className="act-unread-dot" />}
                          <button
                            className="act-dismiss-btn"
                            title="Dismiss"
                            onClick={(e) => handleDismissNotif(e, n.id)}
                          >×</button>
                        </Space>
                      </div>
                      {n.message && <Text type="secondary" className="act-item-sub">{n.message}</Text>}
                      <Text type="secondary" className="act-item-sub">{dayjs(n.created_at).fromNow()}</Text>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ── Empty state ── */}
        {activeQueue.length === 0 && finishedQueue.length === 0 && orphanServerDocs.length === 0 && notifications.length === 0 && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<Text type="secondary">No activity yet</Text>} style={{ margin: "40px 0" }} />
        )}
      </Drawer>
    </>
  );
}

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const v = localStorage.getItem("ocr-sidebar-collapsed");
      return v !== null ? v === "true" : true;
    } catch { return true; }
  });
  const [profileOpen, setProfileOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [searchPaletteOpen, setSearchPaletteOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [searchHistory, setSearchHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ocr-search-history") || "[]"); } catch { return []; }
  });
  const [searchSuggestions, setSearchSuggestions] = useState([]);
  const searchInputRef = useRef(null);
  const searchDocCacheRef = useRef(null);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [health, setHealth] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, token, signOut, refreshUser } = useAuth();
  const { isDark, setTheme } = useTheme();
  const { allowedRoutes, roles, activeRole, switchRole, loadingRoutes } = useRBAC();

  const [tenantBranding, setTenantBranding] = useState({ logo_data: "", primary_color: "", app_name: "" });

  useEffect(() => {
    if (!token) return;
    getTenantBranding(token)
      .then((b) => {
        setTenantBranding(b);
        if (b.app_name) document.title = b.app_name;
        if (b.primary_color) {
          document.documentElement.style.setProperty("--color-primary", b.primary_color);
        }
      })
      .catch(() => {});
  }, [token]);

  // Build sidebar menu items dynamically from RBAC-allowed routes
  const menuItems = (
    allowedRoutes.length > 0
      ? allowedRoutes.map((r) => ({
          key: r.path,
          icon: ROUTE_ICONS[r.icon] ?? <FileTextOutlined />,
          label: r.label,
        }))
      : _staticMenuItems // fallback while routes are loading
  ).map((item) => ({ ...item, title: collapsed ? (ROUTE_TOOLTIPS[item.key] ?? item.label) : undefined }));

  useEffect(() => {
    if (!token) return;
    getUserPreferences(token)
      .then((prefs) => {
        if (prefs?.theme) setTheme(prefs.theme === "dark");
        if (prefs?.sidebar_collapsed !== undefined) {
          setCollapsed(prefs.sidebar_collapsed);
          try { localStorage.setItem("ocr-sidebar-collapsed", String(prefs.sidebar_collapsed)); } catch { /* ignore */ }
        }
      })
      .catch(() => {});
  }, [token, setTheme]);

  const saveCollapsed = useCallback((next) => {
    setCollapsed(next);
    try { localStorage.setItem("ocr-sidebar-collapsed", String(next)); } catch { /* ignore */ }
    if (!token) return;
    setUserPreferences(token, { sidebar_collapsed: next }).catch(() => {});
  }, [token]);

  const saveSearchHistory = useCallback((term) => {
    setSearchHistory((prev) => {
      const updated = [term, ...prev.filter((s) => s !== term)].slice(0, 8);
      try { localStorage.setItem("ocr-search-history", JSON.stringify(updated)); } catch { /* ignore */ }
      return updated;
    });
  }, []);

  const closeSearchPalette = useCallback(() => {
    setSearchPaletteOpen(false);
    setGlobalSearch("");
    setSearchSuggestions([]);
  }, []);

  const buildSuggestions = useCallback((val) => {
    if (!val.trim()) {
      setSearchSuggestions(searchHistory.map((h) => ({ value: h, type: "history" })));
      return;
    }
    const q = val.toLowerCase();
    const docs = (searchDocCacheRef.current || [])
      .filter((name) => name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((name) => ({ value: name, type: "document" }));
    setSearchSuggestions(docs);
  }, [searchHistory]);

  const handleSearchChange = useCallback((val) => {
    setGlobalSearch(val ?? "");
    buildSuggestions(val ?? "");
  }, [buildSuggestions]);

  const handleSearch = useCallback((term) => {
    const t = (term || "").trim();
    if (!t) return;
    saveSearchHistory(t);
    navigate(`/documents?q=${encodeURIComponent(t)}`);
    setSearchPaletteOpen(false);
    setGlobalSearch("");
    setSearchSuggestions([]);
  }, [saveSearchHistory, navigate]);

  useEffect(() => {
    const fetchHealth = async () => {
      const result = await checkHealth();
      setHealth(result);
    };
    fetchHealth();
    const interval = setInterval(fetchHealth, 60000);
    return () => clearInterval(interval);
  }, []);

  // Populate document name cache for search suggestions (lazy, once)
  useEffect(() => {
    getDocuments()
      .then((docs) => { searchDocCacheRef.current = docs.map((d) => d.name); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
        return;

      if (e.ctrlKey && e.key === "u") {
        e.preventDefault();
        navigate("/upload");
      } else if (e.ctrlKey && e.key === "d") {
        e.preventDefault();
        navigate("/documents");
      } else if (e.ctrlKey && e.key === "k") {
        e.preventDefault();
        setSearchPaletteOpen(true);
      } else if (e.key === "?") {
        setShortcutsOpen(true);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [navigate]);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  const getBreadcrumbs = () => {
    const paths = location.pathname.split("/").filter(Boolean);
    const items = [
      {
        title: (
          <Link to="/">
            <DashboardOutlined className="u-mr-4" />
            Home
          </Link>
        ),
      },
    ];

    let currentPath = "";
    paths.forEach((path) => {
      currentPath += `/${path}`;
      const config = breadcrumbConfig[currentPath];
      const title =
        config?.title || path.charAt(0).toUpperCase() + path.slice(1);
      const icon = config?.icon || null;
      items.push({
        title: (
          <Link to={currentPath}>
            {icon && <span className="u-mr-4">{icon}</span>}
            {title}
          </Link>
        ),
      });
    });

    return items;
  };

  const selectedKey =
    location.pathname === "/"
      ? "/"
      : `/${location.pathname.split("/")[1]}`;

  return (
    <AssistantProvider>
    <>
    <div
      className={`sider-overlay${isMobile && !collapsed ? ' visible' : ''}`}
      onClick={() => saveCollapsed(true)}
    />
    <Layout className="app-layout">
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={(next, type) => {
          // 'responsive' fires automatically from Ant Design's breakpoint evaluation —
          // ignore it so it never overwrites the user's saved preference.
          if (type !== 'responsive') saveCollapsed(next);
        }}
        className="app-sider"
        theme={isDark ? "dark" : "light"}
        width={220}
        breakpoint="lg"
        collapsedWidth={isMobile ? 0 : 80}
        onBreakpoint={(broken) => {
          setIsMobile(broken);
          if (broken) setCollapsed(true); // collapse visually on mobile, but don't save to DB/localStorage
        }}
      >

        <div className="app-logo-enhanced">
          <div className="app-logo-icon">
            <FileTextOutlined />
          </div>
          {!collapsed && (
            <div className="app-logo-text-wrap">
              <div className="app-logo-text">OCR System</div>
              <div className="app-version-badge">v1.0.0</div>
            </div>
          )}

          {isMobile && !collapsed && (
            <Button
              type="text"
              icon={<MenuFoldOutlined />}
              onClick={() => saveCollapsed(true)}
              className="u-ui-2"
            />
          )}
        </div>

        <div className="sider-menu-wrapper">
          <Menu
            theme={isDark ? "dark" : "light"}
            mode="inline"
            selectedKeys={[selectedKey]}
            onClick={(e) => { navigate(e.key); if (isMobile) saveCollapsed(true); }}
            items={menuItems}
            className="u-bdr-none"
          />
        </div>

        <div className="sider-footer">
          <div className="sider-footer-inner">
            <CloudServerOutlined className="u-sider-footer" />
            <span
              className={`health-dot ${
                health?.status === "healthy"
                  ? "online"
                  : health === null
                    ? "checking"
                    : "offline"
              }`}
            />
            {!collapsed && (
              <span>
                {health?.status === "healthy"
                  ? "Engine Online"
                  : health === null
                    ? "Checking..."
                    : "Engine Offline"}
              </span>
            )}
          </div>

          <div className="sider-user-row">
            <Tooltip title={collapsed ? (
              user?.display_name ||
              [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
              user?.username ||
              "Profile"
            ) : "Edit profile"} placement="right">
              <button
                type="button"
                className="sider-avatar sider-avatar--btn"
                onClick={() => setProfileOpen(true)}
                aria-label="Edit profile"
              >
                {user?.avatar_data
                  ? <Avatar size={26} src={user.avatar_data} style={{ flexShrink: 0 }} />
                  : <span className="sider-avatar-icon">
                      {activeRole === "admin" ? <CrownOutlined /> : <UserOutlined />}
                    </span>
                }
              </button>
            </Tooltip>
            {!collapsed && (
              <span className="sider-username">
                {user?.display_name ||
                  [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
                  user?.username ||
                  "—"}
              </span>
            )}
            <Tooltip title="Sign out" placement="right">
              <Button
                type="text"
                size="small"
                icon={<LogoutOutlined />}
                onClick={signOut}
                className="u-ui-1"
              />
            </Tooltip>
          </div>

          {roles.length > 1 && (
            <div className="sider-role-switcher">
              {roles.map((r) => {
                const isActive = r === activeRole;
                return (
                  <Tooltip
                    key={r}
                    title={collapsed ? (r === "admin" ? "Admin mode" : "User mode") : undefined}
                    placement="right"
                  >
                    <button
                      type="button"
                      className={`sider-role-pill sider-role-pill--${r}${isActive ? " active" : ""}`}
                      onClick={() => !isActive && switchRole(r)}
                      disabled={loadingRoutes}
                      aria-pressed={isActive}
                    >
                      {r === "admin" ? <CrownOutlined /> : <TeamOutlined />}
                      {!collapsed && <span>{r === "admin" ? "Admin" : "User"}</span>}
                      {loadingRoutes && isActive && (
                        <SyncOutlined spin style={{ fontSize: 9, marginLeft: 2 }} />
                      )}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          )}
        </div>
      </Sider>

      <Layout
        className={`app-layout-main u-app-layout-main${isMobile ? " app-layout-mobile" : ""}${collapsed ? " app-layout-collapsed" : ""}`}
        style={{ marginLeft: isMobile ? 0 : collapsed ? 80 : 220 }}
      >
        <Header className={`app-header${isMobile ? " app-header-mobile" : ""}`}>
          <div className="u-app-header">
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => saveCollapsed(!collapsed)}
            />
          </div>

          <div className="app-header-logo">
            {tenantBranding.logo_data ? (
              <img
                src={tenantBranding.logo_data}
                alt={tenantBranding.app_name || "Logo"}
                style={{ maxHeight: 36, maxWidth: 160, objectFit: "contain" }}
                onError={(e) => { e.target.style.display = "none"; }}
              />
            ) : (
              <SingularitySVG
                className={`app-header-logo-svg${isDark ? " app-header-logo-dark" : ""}`}
              />
            )}
          </div>

          <div className="u-ui">
            {!isMobile && (
              <Tooltip title="Search documents (Ctrl+K)">
                <Button
                  type="text"
                  icon={<SearchOutlined />}
                  className="app-header-icon-btn"
                  onClick={() => setSearchPaletteOpen(true)}
                />
              </Tooltip>
            )}
            {!isMobile && (
              <Tooltip
                title={
                  <div className="u-fs-12">
                    <div>
                      <strong>Keyboard Shortcuts</strong>
                    </div>
                    <div className="u-mt-4">
                      <code>Ctrl+U</code> Upload document
                      <br />
                      <code>Ctrl+D</code> Go to Documents
                    </div>
                  </div>
                }
              >
                <Button
                  type="text"
                  icon={<QuestionCircleOutlined />}
                  className="app-header-icon-btn"
                  onClick={() => setShortcutsOpen(true)}
                />
              </Tooltip>
            )}
          </div>
        </Header>

        <Content className="app-content">
          <div className="app-breadcrumb-bar">
            <Breadcrumb items={getBreadcrumbs()} />
          </div>
          <ErrorBoundary key={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </Content>
      </Layout>
    </Layout>
    <FloatingActions />
    <AssistantPanel />
    <ProfileModal
      open={profileOpen}
      onClose={() => setProfileOpen(false)}
      user={user}
      token={token}
      refreshUser={refreshUser}
    />
    <Modal
      open={searchPaletteOpen}
      onCancel={closeSearchPalette}
      footer={null}
      title={null}
      closable={false}
      destroyOnClose
      width={560}
      style={{ top: 100 }}
      className="search-palette-modal"
      styles={{ body: { padding: 0 } }}
      maskClosable
      afterOpenChange={(open) => { if (open) searchInputRef.current?.focus(); }}
    >
      <div className="search-palette">
        <div className="search-palette-input-row">
          <SearchOutlined className="search-palette-search-icon" />
          <input
            ref={searchInputRef}
            className="search-palette-native-input"
            placeholder="Search documents…"
            value={globalSearch}
            onChange={(e) => handleSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSearch(globalSearch);
              if (e.key === "Escape") closeSearchPalette();
            }}
          />
          {globalSearch ? (
            <button
              className="search-palette-clear-btn"
              onMouseDown={(e) => {
                e.preventDefault();
                setGlobalSearch("");
                setSearchSuggestions([]);
                searchInputRef.current?.focus();
              }}
            >
              <CloseCircleOutlined />
            </button>
          ) : (
            <kbd className="search-palette-esc-hint">Esc</kbd>
          )}
        </div>

        {searchSuggestions.length > 0 && (
          <div className="search-palette-results">
            {searchSuggestions.some((s) => s.type === "history") && (
              <>
                <div className="search-palette-section-header">
                  <span>Recent searches</span>
                  <button
                    className="search-palette-clear-history"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSearchHistory([]);
                      setSearchSuggestions([]);
                      try { localStorage.removeItem("ocr-search-history"); } catch { /* ignore */ }
                      searchInputRef.current?.focus();
                    }}
                  >
                    Clear all
                  </button>
                </div>
                {searchSuggestions.filter((s) => s.type === "history").map((item) => (
                  <button
                    key={item.value}
                    className="search-palette-item"
                    onMouseDown={(e) => { e.preventDefault(); handleSearch(item.value); }}
                  >
                    <HistoryOutlined className="search-palette-item-icon" />
                    <span className="search-palette-item-text">{item.value}</span>
                    <span className="search-palette-item-enter">↵</span>
                  </button>
                ))}
              </>
            )}
            {searchSuggestions.some((s) => s.type === "document") && (
              <>
                <div className="search-palette-section-header">
                  <span>Documents</span>
                </div>
                {searchSuggestions.filter((s) => s.type === "document").map((item) => (
                  <button
                    key={item.value}
                    className="search-palette-item"
                    onMouseDown={(e) => { e.preventDefault(); handleSearch(item.value); }}
                  >
                    <FileTextOutlined className="search-palette-item-icon" />
                    <span className="search-palette-item-text">{item.value}</span>
                    <span className="search-palette-item-enter">↵</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {!globalSearch && searchSuggestions.length === 0 && (
          <div className="search-palette-empty">
            Type to search, or press <kbd>↵</kbd> to browse all documents
          </div>
        )}

        <div className="search-palette-footer">
          <span><kbd>↵</kbd> search</span>
          <span><kbd>↑↓</kbd> navigate</span>
          <span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </Modal>
    <Modal
      open={shortcutsOpen}
      onCancel={() => setShortcutsOpen(false)}
      footer={null}
      title="Keyboard Shortcuts"
      width={400}
    >
      <table style={{ width: "100%", borderCollapse: "collapse", lineHeight: 2 }}>
        <tbody>
          {[
            ["Ctrl+K", "Open search palette"],
            ["Ctrl+U", "Go to Upload"],
            ["Ctrl+D", "Go to Documents"],
            ["?",      "Open this reference (outside inputs)"],
            ["F2",     "Rename selected folder (Folder Tree)"],
            ["Delete", "Delete selected folder (Folder Tree)"],
          ].map(([key, desc]) => (
            <tr key={key}>
              <td style={{ paddingRight: 16, whiteSpace: "nowrap" }}>
                <code style={{ fontSize: 12 }}>{key}</code>
              </td>
              <td style={{ color: "var(--ant-color-text-secondary, #666)", fontSize: 13 }}>{desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  </>
  </AssistantProvider>
  );
}
