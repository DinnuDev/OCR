import {
  ApartmentOutlined,
  BulbFilled,
  BulbOutlined,
  CheckCircleOutlined,
  CloudServerOutlined,
  DashboardOutlined,
  DeploymentUnitOutlined,
  FileTextOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  UploadOutlined,
  UserOutlined,
  WarningFilled,
} from "@ant-design/icons";
import { Badge, Breadcrumb, Button, Drawer, Layout, Menu, Progress, Space, Tag, Tooltip, Typography } from "antd";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { Component, useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "../contexts/ThemeContext.jsx";
import { useAuth } from "../contexts/AuthContext.jsx";
import { checkHealth, getDocuments } from "../services/documentService";
import { getUserPreferences, setUserPreferences } from "../services/authService";
import "./AppLayout.css";

dayjs.extend(relativeTime);
const { Text, Title } = Typography;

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

const menuItems = [
  { key: "/", icon: <DashboardOutlined />, label: "Dashboard" },
  { key: "/upload", icon: <UploadOutlined />, label: "Upload" },
  { key: "/documents", icon: <FileTextOutlined />, label: "Documents" },
  { key: "/schemas", icon: <ApartmentOutlined />, label: "Schema Builder" },
  { key: "/rules", icon: <ThunderboltOutlined />, label: "Rule Engine" },
  { key: "/workflows", icon: <DeploymentUnitOutlined />, label: "Workflows" },
];

const breadcrumbConfig = {
  "/": { title: "Dashboard", icon: <DashboardOutlined /> },
  "/upload": { title: "Upload", icon: <UploadOutlined /> },
  "/documents": { title: "Documents", icon: <FileTextOutlined /> },
  "/viewer": { title: "Document Viewer", icon: <FileTextOutlined /> },
  "/schemas": { title: "Schema Builder", icon: <ApartmentOutlined /> },
  "/rules":      { title: "Rule Engine",      icon: <ThunderboltOutlined /> },
  "/workflows": { title: "Workflows",          icon: <DeploymentUnitOutlined /> },
};

function FloatingActions() {
  const { isDark, toggleTheme } = useTheme();
  const { token } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeDocs, setActiveDocs] = useState([]);

  const handleToggleTheme = async () => {
    toggleTheme();
    if (token) {
      try {
        await setUserPreferences(token, { theme: isDark ? "light" : "dark" });
      } catch {

      }
    }
  };

  useEffect(() => {
    const poll = async () => {
      try {
        const docs = await getDocuments();
        setActiveDocs(docs.filter((d) => d.status === "processing" || d.status === "pending"));
      } catch {}
    };
    poll();
    const interval = setInterval(poll, 5000);
    return () => clearInterval(interval);
  }, []);

  const activeCount = activeDocs.length;

  return (
    <>
      <div className="fab-group">
        <Tooltip title={`Active Jobs${activeCount > 0 ? ` (${activeCount})` : " — None"}`} placement="left">
          <Badge count={activeCount} offset={[-4, 4]} color="#1677ff">
            <Button
              className="fab-btn"
              shape="circle"
              size="large"
              type={activeCount > 0 ? "primary" : "default"}
              icon={<SyncOutlined spin={activeCount > 0} />}
              onClick={() => setDrawerOpen(true)}
            />
          </Badge>
        </Tooltip>
        <Tooltip title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"} placement="left">
          <Button
            className="fab-btn fab-theme-btn"
            shape="circle"
            size="large"
            icon={isDark ? <BulbFilled /> : <BulbOutlined />}
            onClick={handleToggleTheme}
          />
        </Tooltip>
      </div>

      <Drawer
        title={
          <Space>
            <SyncOutlined spin={activeCount > 0} />
            <span>Active Processing</span>
            {activeCount > 0 && <Badge count={activeCount} color="#1677ff" />}
          </Space>
        }
        placement="right"
        width={380}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      >
        {activeCount === 0 ? (
          <div style={{ textAlign: "center", padding: "56px 0" }}>
            <CheckCircleOutlined style={{ fontSize: 44, color: "#52c41a", display: "block", marginBottom: 14 }} />
            <Text strong style={{ display: "block", marginBottom: 6 }}>All caught up!</Text>
            <Text type="secondary" style={{ fontSize: 13 }}>No documents are currently being processed.</Text>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {activeDocs.map((doc) => (
              <div key={doc.id} className="fab-progress-item">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
                    <Text strong style={{ display: "block", fontSize: 13 }} ellipsis>{doc.name}</Text>
                    <Text type="secondary" style={{ fontSize: 11 }}>{dayjs(doc.uploadedAt).fromNow()}</Text>
                  </div>
                  <Tag color={doc.status === "processing" ? "blue" : "orange"} style={{ flexShrink: 0, marginRight: 0 }}>
                    {doc.status}
                  </Tag>
                </div>
                <Progress
                  percent={doc.status === "processing" ? 60 : 15}
                  status="active"
                  size="small"
                  showInfo={false}
                  strokeColor={doc.status === "processing" ? "#1677ff" : "#faad14"}
                />
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </>
  );
}

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [health, setHealth] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, token, signOut } = useAuth();
  const { setTheme } = useTheme();

  useEffect(() => {
    if (!token) return;
    getUserPreferences(token)
      .then((prefs) => {
        if (prefs?.theme) setTheme(prefs.theme === "dark");
      })
      .catch(() => {});

  }, [token]);

  useEffect(() => {
    const fetchHealth = async () => {
      const result = await checkHealth();
      setHealth(result);
    };
    fetchHealth();
    const interval = setInterval(fetchHealth, 60000);
    return () => clearInterval(interval);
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
            <DashboardOutlined style={{ marginRight: 4 }} />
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
            {icon && <span style={{ marginRight: 4 }}>{icon}</span>}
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
    <>
    <div
      className={`sider-overlay${isMobile && !collapsed ? ' visible' : ''}`}
      onClick={() => setCollapsed(true)}
    />
    <Layout className="app-layout">
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        className="app-sider"
        theme="dark"
        width={220}
        breakpoint="lg"
        collapsedWidth={isMobile ? 0 : 80}
        onBreakpoint={(broken) => {
          setIsMobile(broken);
          if (broken) setCollapsed(true);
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
              onClick={() => setCollapsed(true)}
              style={{ color: "rgba(255,255,255,0.65)", marginLeft: "auto", flexShrink: 0 }}
            />
          )}
        </div>

        <div className="sider-menu-wrapper">
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[selectedKey]}
            onClick={(e) => { navigate(e.key); if (isMobile) setCollapsed(true); }}
            items={menuItems}
            style={{ borderRight: "none" }}
          />
        </div>

        <div className="sider-footer">
          <div className="sider-footer-inner">
            <CloudServerOutlined style={{ fontSize: 12, flexShrink: 0 }} />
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
            <UserOutlined style={{ fontSize: 12, flexShrink: 0, opacity: 0.6 }} />
            {!collapsed && (
              <span className="sider-username">{user?.username ?? "—"}</span>
            )}
            <Tooltip title="Sign out" placement="right">
              <Button
                type="text"
                size="small"
                icon={<LogoutOutlined />}
                onClick={signOut}
                style={{ color: "rgba(255,255,255,0.45)", marginLeft: "auto", flexShrink: 0 }}
              />
            </Tooltip>
          </div>
        </div>
      </Sider>

      <Layout
        className="app-layout-main"
        style={{ 
          marginLeft: isMobile ? 0 : collapsed ? 80 : 220,
          transition: "margin-left 0.2s",
          minWidth: 0,
        }}
      >
        <Header className="app-header">
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed(!collapsed)}
            />
            <Breadcrumb items={getBreadcrumbs()} />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Tooltip
              title={
                <div style={{ fontSize: 12 }}>
                  <div>
                    <strong>Keyboard Shortcuts</strong>
                  </div>
                  <div style={{ marginTop: 4 }}>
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
              />
            </Tooltip>
          </div>
        </Header>

        <Content className="app-content">
          <ErrorBoundary key={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </Content>
      </Layout>
    </Layout>
    <FloatingActions />
  </>
  );
}
