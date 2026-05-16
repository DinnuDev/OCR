import {
  ApiOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  DashboardOutlined,
  FileTextOutlined,
  LineChartOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { Alert, Button, message, Modal, Space, Typography } from "antd";
import { useEffect, useState } from "react";
import { useAuth } from "../../contexts/AuthContext";
import { setUserPreferences } from "../../services/authService";

const { Text } = Typography;

const WIDGET_ICONS = {
  stats: <DashboardOutlined />,
  recentDocs: <FileTextOutlined />,
  engineStatus: <ApiOutlined />,
  processingOverview: <ThunderboltOutlined />,
  activityTimeline: <ClockCircleOutlined />,
  documentTypes: <BarChartOutlined />,
  weeklyTrend: <LineChartOutlined />,
  quickActions: <ThunderboltOutlined />,
};

export default function CustomizeModal({ open, widgets, onClose, onWidgetsSaved }) {
  const { token } = useAuth();
  const [tempWidgets, setTempWidgets] = useState(widgets);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setTempWidgets(widgets);
  }, [open, widgets]);

  const toggleWidget = (widgetId) => {
    setTempWidgets((prev) => ({
      ...prev,
      [widgetId]: { ...prev[widgetId], enabled: !prev[widgetId].enabled },
    }));
  };

  const resetWidgets = () => setTempWidgets(widgets);

  const handleSave = async () => {
    if (!token) {
      message.error("Not authenticated. Please login again.");
      return;
    }
    try {
      await setUserPreferences(token, { dashboard_widgets: tempWidgets });
      message.success("Widget preferences saved");
      onWidgetsSaved(tempWidgets);
    } catch (error) {
      message.error(`Failed to save widget preferences: ${error.message}`);
    }
  };

  const allEnabled = Object.values(tempWidgets).every((w) => w.enabled);

  return (
    <Modal
      title={<Space><DashboardOutlined />Customize Dashboard</Space>}
      open={open}
      onCancel={onClose}
      footer={[
        <Button key="reset" onClick={resetWidgets}>Reset to Default</Button>,
        <Button key="cancel" onClick={onClose}>Cancel</Button>,
        <Button key="save" type="primary" onClick={handleSave}>Done</Button>,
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
            {Object.values(tempWidgets).filter((w) => w.enabled).length} /{" "}
            {Object.values(tempWidgets).length} widgets selected
          </Text>
          <button
            type="button"
            className="dash-widget-selectall"
            onClick={() => {
              setTempWidgets((prev) => {
                const updated = {};
                Object.keys(prev).forEach((key) => {
                  updated[key] = { ...prev[key], enabled: !allEnabled };
                });
                return updated;
              });
            }}
          >
            {allEnabled ? "Deselect all" : "Select all"}
          </button>
        </div>
        <div className="dash-widget-grid">
          {Object.values(tempWidgets)
            .sort((a, b) => a.order - b.order)
            .map((widget) => (
              <button
                key={widget.id}
                type="button"
                className={`dash-widget-card${widget.enabled ? " checked" : ""}`}
                onClick={() => toggleWidget(widget.id)}
                aria-pressed={widget.enabled}
              >
                <span className="dash-widget-card-icon">
                  {WIDGET_ICONS[widget.id]}
                </span>
                <span className="dash-widget-card-label">{widget.name}</span>
                {widget.enabled && (
                  <CheckCircleOutlined className="dash-widget-card-check" />
                )}
              </button>
            ))}
        </div>
      </div>
    </Modal>
  );
}
