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
import { Component, useCallback, useEffect, useState } from "react";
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
        {activeCount > 0 && (
          <Tooltip title={`Active Jobs (${activeCount})`} placement="left">
            <Badge count={activeCount} offset={[-4, 4]} color="#1677ff">
              <Button
                className="fab-btn"
                shape="circle"
                size="large"
                type="primary"
                icon={<SyncOutlined spin />}
                onClick={() => setDrawerOpen(true)}
              />
            </Badge>
          </Tooltip>
        )}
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
          <div className="u-ui-9">
            <CheckCircleOutlined className="u-ui-8" />
            <Text strong className="u-ui-7">All caught up!</Text>
            <Text type="secondary" className="u-fs-13">No documents are currently being processed.</Text>
          </div>
        ) : (
          <div className="u-ui-6">
            {activeDocs.map((doc) => (
              <div key={doc.id} className="fab-progress-item">
                <div className="u-fab-progress-item">
                  <div className="u-ui-5">
                    <Text strong className="u-ui-4" ellipsis>{doc.name}</Text>
                    <Text type="secondary" className="u-fs-11">{dayjs(doc.uploadedAt).fromNow()}</Text>
                  </div>
                  <Tag color={doc.status === "processing" ? "blue" : "orange"} className="u-ui-3">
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
  const [collapsed, setCollapsed] = useState(true);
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
        if (prefs?.sidebar_collapsed !== undefined) setCollapsed(prefs.sidebar_collapsed);
      })
      .catch(() => {});

  }, [token]);

  const saveCollapsed = useCallback((next) => {
    setCollapsed(next);
    if (!token) return;
    setUserPreferences(token, { sidebar_collapsed: next }).catch(() => {});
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
    <>
    <div
      className={`sider-overlay${isMobile && !collapsed ? ' visible' : ''}`}
      onClick={() => saveCollapsed(true)}
    />
    <Layout className="app-layout">
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={saveCollapsed}
        className="app-sider"
        theme="dark"
        width={220}
        breakpoint="lg"
        collapsedWidth={isMobile ? 0 : 80}
        onBreakpoint={(broken) => {
          setIsMobile(broken);
          if (broken) saveCollapsed(true);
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
            theme="dark"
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
            <UserOutlined className="u-sider-user-row" />
            {!collapsed && (
              <span className="sider-username">{user?.username ?? "—"}</span>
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
        </div>
      </Sider>

      <Layout
        className="app-layout-main u-app-layout-main"
        style={{ marginLeft: isMobile ? 0 : collapsed ? 80 : 220 }}
      >
        <Header className="app-header">
          <div className="u-app-header">
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => saveCollapsed(!collapsed)}
            />
            <Breadcrumb items={getBreadcrumbs()} />
          </div>

          <div className="u-ui">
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
