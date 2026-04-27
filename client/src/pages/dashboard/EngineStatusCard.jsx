import {
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  GlobalOutlined,
} from "@ant-design/icons";
import { Card, Skeleton, Space, Tag, Tooltip, Typography } from "antd";

const { Text } = Typography;

export default function EngineStatusCard({ healthStatus, loading }) {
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
              <span className={`health-dot ${isOnline ? "online" : "offline"} u-mr-5`} />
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
