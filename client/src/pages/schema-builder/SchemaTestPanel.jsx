import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExperimentOutlined,
  LeftOutlined,
  RightOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Badge,
  Button,
  Descriptions,
  message,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import { useEffect, useState } from "react";
import { getDocuments, postProcessDocument } from "../../services/documentService";

const { Text } = Typography;

const formatSchemaName = (s) =>
  s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function SchemaTestPanel({ schemaType, panelOpen, onToggle, isMobile }) {
  const [documents, setDocuments] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setDocsLoading(true);
    getDocuments()
      .then((docs) => setDocuments(docs.filter((d) => d.status === "completed")))
      .catch(() => {})
      .finally(() => setDocsLoading(false));
  }, []);

  const handleRun = async () => {
    if (!selectedDoc) { message.warning("Select a document first"); return; }
    setRunning(true);
    setResult(null);
    setError(null);
    try {
      const res = await postProcessDocument(selectedDoc, schemaType || undefined);
      setResult(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setRunning(false);
    }
  };

  const extracted = result
    ? Object.values(result.data || {}).filter((v) => v !== null && v !== undefined).length
    : 0;
  const total = result ? Object.keys(result.data || {}).length : 0;

  return (
    <div className="test-panel">
      {!isMobile && (
        <div className="test-panel-header" onClick={onToggle}>
          <Space size={8} className="u-ui-61">
            <ExperimentOutlined
              className="u-shrink-0"
              style={{ color: panelOpen ? "#1677ff" : "#8c8c8c" }}
            />
            {panelOpen && <Text strong className="u-fs-13">Test Extraction</Text>}
            {panelOpen && schemaType && (
              <Tag color="blue" className="u-ui-97">
                {formatSchemaName(schemaType)}
              </Tag>
            )}
          </Space>
          <Button
            type="text"
            size="small"
            icon={
              panelOpen ? (
                <RightOutlined className="u-fs-10" />
              ) : (
                <LeftOutlined className="u-fs-10" />
              )
            }
            onClick={(e) => { e.stopPropagation(); onToggle(); }}
            className="u-shrink-0"
          />
        </div>
      )}

      {(panelOpen || isMobile) && (
        <div className="test-panel-body">
          <div className="test-panel-controls">
            <Select
              showSearch
              placeholder={
                docsLoading
                  ? "Loading documents\u2026"
                  : documents.length === 0
                  ? "No completed documents"
                  : "Select a document\u2026"
              }
              options={documents.map((d) => ({ value: d.id, label: d.name }))}
              value={selectedDoc}
              onChange={setSelectedDoc}
              className="u-w-100pct"
              size="small"
              loading={docsLoading}
              filterOption={(input, opt) =>
                opt.label.toLowerCase().includes(input.toLowerCase())
              }
              notFoundContent={
                <Text type="secondary" className="u-fs-12">No completed documents</Text>
              }
            />
            <Button
              type="primary"
              size="small"
              icon={<ExperimentOutlined />}
              loading={running}
              onClick={handleRun}
              disabled={!selectedDoc}
              className="u-ui-96"
            >
              Run Extraction
            </Button>
          </div>

          {error && (
            <Alert type="error" message={error} showIcon className="u-fs-12" />
          )}

          {result && (
            <div className="test-result">
              <div className="test-result-meta">
                <Tag
                  color={result.valid ? "success" : "warning"}
                  icon={result.valid ? <CheckCircleOutlined /> : <CloseCircleOutlined />}
                >
                  {result.valid ? "Valid" : "Invalid"}
                </Tag>
                <Badge
                  count={`${extracted}/${total}`}
                  className="u-fs-11"
                  style={{ backgroundColor: extracted > 0 ? "#1677ff" : "#bbb" }}
                />
              </div>
              <div className="test-result-doctype">
                <Text type="secondary" className="u-fs-11">Detected: </Text>
                <Text code className="u-fs-11">{result.document_type}</Text>
              </div>

              {result.errors?.length > 0 && (
                <Alert
                  type="warning"
                  className="u-fs-12"
                  message={result.errors.join(" \u00b7 ")}
                />
              )}

              <Descriptions
                bordered
                size="small"
                column={1}
                className="test-descriptions"
                items={Object.entries(result.data || {}).map(([k, v]) => ({
                  key: k,
                  label: <Text code className="u-fs-11">{k}</Text>,
                  children:
                    v !== null && v !== undefined ? (
                      <Text className="u-fs-12">{String(v)}</Text>
                    ) : (
                      <Text type="secondary" className="u-fs-12">&mdash;</Text>
                    ),
                }))}
              />
            </div>
          )}

          {!result && !error && !running && (
            <div className="test-empty">
              <ExperimentOutlined className="u-test-empty" />
              <Text type="secondary" className="u-ui-95">
                Select a completed document and click Run Extraction
              </Text>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
