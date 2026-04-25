import {
  ApartmentOutlined,
  CloudServerOutlined,
  DashboardOutlined,
  FileTextOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  QuestionCircleOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { Breadcrumb, Button, Layout, Menu, Tooltip } from "antd";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { checkHealth } from "../services/documentService";

const { Header, Sider, Content } = Layout;

const menuItems = [
  { key: "/", icon: <DashboardOutlined />, label: "Dashboard" },
  { key: "/upload", icon: <UploadOutlined />, label: "Upload" },
  { key: "/documents", icon: <FileTextOutlined />, label: "Documents" },
  { key: "/schemas", icon: <ApartmentOutlined />, label: "Schema Builder" },
];

const breadcrumbConfig = {
  "/": { title: "Dashboard", icon: <DashboardOutlined /> },
  "/upload": { title: "Upload", icon: <UploadOutlined /> },
  "/documents": { title: "Documents", icon: <FileTextOutlined /> },
  "/viewer": { title: "Document Viewer", icon: <FileTextOutlined /> },
  "/schemas": { title: "Schema Builder", icon: <ApartmentOutlined /> },
};

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [health, setHealth] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();

  // Poll health every 60 seconds
  useEffect(() => {
    const fetchHealth = async () => {
      const result = await checkHealth();
      setHealth(result);
    };
    fetchHealth();
    const interval = setInterval(fetchHealth, 60000);
    return () => clearInterval(interval);
  }, []);

  // Keyboard shortcuts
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
        {/* Logo */}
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
        </div>

        {/* Nav Menu — scrollable middle area */}
        <div className="sider-menu-wrapper">
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[selectedKey]}
            onClick={(e) => navigate(e.key)}
            items={menuItems}
            style={{ borderRight: "none" }}
          />
        </div>

        {/* Health Footer */}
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
        </div>
      </Sider>

      <Layout
        className="app-layout-main"
        style={{ 
          marginLeft: isMobile ? 0 : collapsed ? 80 : 220,
          transition: "margin-left 0.2s", 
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
                style={{ color: "#999" }}
              />
            </Tooltip>
          </div>
        </Header>

        <Content className="app-content">
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
