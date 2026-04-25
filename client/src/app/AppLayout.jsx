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
        trigger={null}
        collapsible
        collapsed={collapsed}
        className="app-sider"
        theme="dark"
        width={220}
        breakpoint="lg"
        collapsedWidth={window.innerWidth < 768 ? 0 : 80}
        onBreakpoint={(broken) => {
          if (broken && window.innerWidth < 768) {
            setCollapsed(true);
          }
        }}
      >
        {/* Enhanced Logo */}
        <div className="app-logo-enhanced">
          <div className="app-logo-icon">
            <FileTextOutlined />
          </div>
          {!collapsed && (
            <div>
              <div className="app-logo-text">OCR System</div>
              <div className="app-version-badge">v1.0.0</div>
            </div>
          )}
        </div>

        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          onClick={(e) => navigate(e.key)}
          items={menuItems}
          style={{ borderRight: "none", flex: 1 }}
        />

        {/* Sidebar Footer - Health Status */}
        {!collapsed && (
          <div className="sider-footer">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <CloudServerOutlined style={{ fontSize: 12 }} />
              <span
                className={`health-dot ${
                  health?.status === "healthy"
                    ? "online"
                    : health === null
                      ? "checking"
                      : "offline"
                }`}
              />
              <span>
                {health?.status === "healthy"
                  ? "Engine Online"
                  : health === null
                    ? "Checking..."
                    : "Engine Offline"}
              </span>
            </div>
          </div>
        )}
      </Sider>

      <Layout
        className="app-layout-main"
        style={{ 
          marginLeft: window.innerWidth >= 768 ? (collapsed ? 80 : 220) : 0, 
          transition: "all 0.2s" 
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
