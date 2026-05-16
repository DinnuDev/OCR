import {
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  GlobalOutlined,
  RobotOutlined,
} from "@ant-design/icons";
import { Card, Skeleton, Space, Tag, Tooltip, Typography } from "antd";

const { Text } = Typography;

const PROVIDER_META = {
  ollama: { label: "Ollama", color: "purple" },
  claude: { label: "Claude", color: "purple" },
};

export default function EngineStatusCard({ healthStatus, loading }) {
  const isOnline = healthStatus?.status === "healthy";
  const tesseract = healthStatus?.tesseract;
  const langs = tesseract?.languages || [];
  const llm = healthStatus?.llm;
  const llmProvider = llm?.provider ?? "none";
  const llmAvailable = llm?.available ?? false;
  const meta = PROVIDER_META[llmProvider];

  // Derive the active extraction engine label
  const extractionLabel = (() => {
    if (!meta) {
      // No LLM — Tesseract handles everything
      return tesseract?.installed
        ? { text: "Tesseract", color: "success", tip: "Field extraction via Tesseract OCR" }
        : { text: "Not ready", color: "error", tip: "Tesseract is not installed" };
    }
    // LLM configured
    const model = llm?.name ? llm.name.split("/")[1] ?? llm.name : null;
    const text = model ? `${meta.label} · ${model}` : meta.label;
    return llmAvailable
      ? { text, color: "purple", tip: `LLM field extraction via ${llm?.name ?? meta.label}` }
      : { text: `${meta.label} (not ready)`, color: "warning", tip: "LLM configured but not reachable" };
  })();

  return (
    <Card
      className="dash-engine-card"
      title={<Space size={8}><CloudServerOutlined className="u-c-2F54EB" /><span>Engine Status</span></Space>}
      size="small"
    >
      {loading ? <Skeleton active paragraph={{ rows: 4 }} /> : (
        <div className="engine-rows">
          {/* Server online/offline */}
          <div className="engine-row">
            <span className="engine-row-label">Server</span>
            <span className={`engine-row-val engine-row-${isOnline ? "ok" : "err"}`}>
              <span className={`health-dot ${isOnline ? "online" : "offline"} u-mr-5`} />
              {healthStatus === null ? "Checking\u2026" : isOnline ? "Online" : "Offline"}
            </span>
          </div>

          {/* Active extraction engine — changes dynamically */}
          <div className="engine-row">
            <span className="engine-row-label">
              {meta
                ? <><RobotOutlined className="u-mr-4" />Extraction</>
                : <><CodeOutlined className="u-mr-4" />Extraction</>}
            </span>
            <Tooltip title={extractionLabel.tip}>
              <Tag color={extractionLabel.color} className="u-mr-0">
                {extractionLabel.text}
              </Tag>
            </Tooltip>
          </div>

          {/* OCR base — always Tesseract; shown as "OCR Base" when LLM is active */}
          {meta && (
            <div className="engine-row">
              <span className="engine-row-label"><CodeOutlined className="u-mr-4" />OCR Base</span>
              {tesseract?.installed
                ? <Tag color="default" className="u-mr-0">Tesseract</Tag>
                : <Tag color="error" className="u-mr-0">Not Found</Tag>}
            </div>
          )}

          {/* Languages */}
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

          {/* Storage */}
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

