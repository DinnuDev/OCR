import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExperimentOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Badge,
  Button,
  Descriptions,
  Empty,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import { useEffect, useState } from "react";
import { ModalTitle } from "../../components/common";
import { postProcessDocument } from "../../services/documentService";

const { Text } = Typography;

const fmtSchema = (s) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function ExtractModal({ open, doc, schemas, selectedSchema, onSchemaChange, onClose }) {
  const [extracting, setExtracting] = useState(false);
  const [extractResult, setExtractResult] = useState(null);
  const [extractError, setExtractError] = useState(null);

  useEffect(() => {
    if (open) {
      setExtractResult(null);
      setExtractError(null);
    }
  }, [open, doc?.id]);

  const handleRunExtract = async () => {
    if (!doc) return;
    setExtracting(true);
    setExtractResult(null);
    setExtractError(null);
    try {
      const result = await postProcessDocument(doc.id, selectedSchema || undefined);
      setExtractResult(result);
    } catch (e) {
      setExtractError(e.message);
    } finally {
      setExtracting(false);
    }
  };

  return (
    <Modal
      title={
        <ModalTitle
          icon={<ExperimentOutlined />}
          iconClass="cyan"
          title="Extract Data"
          subtitle={doc ? `\u2014 ${doc.name}` : undefined}
        />
      }
      open={open}
      onCancel={onClose}
      footer={
        <Space className="u-ui-58">
          <div>
            {extractResult && (
              <Space size={6}>
                <Tag
                  color={extractResult.valid ? "success" : "warning"}
                  icon={extractResult.valid ? <CheckCircleOutlined /> : <CloseCircleOutlined />}
                >
                  {extractResult.valid ? "Valid" : "Invalid"}
                </Tag>
                <Badge
                  count={`${
                    Object.values(extractResult.data || {}).filter((v) => v !== null && v !== undefined).length
                  }/${Object.keys(extractResult.data || {}).length} fields`}
                  className="u-ui-57"
                />
              </Space>
            )}
          </div>
          <Space>
            <Button onClick={onClose}>Close</Button>
            <Button
              type="primary"
              icon={<ExperimentOutlined />}
              loading={extracting}
              onClick={handleRunExtract}
            >
              Run Extraction
            </Button>
          </Space>
        </Space>
      }
      width={620}
      destroyOnClose
    >
      <div className="u-mb-12">
        <Text type="secondary" className="u-ui-56">
          Schema (leave blank for auto-detect)
        </Text>
        <Select
          showSearch
          allowClear
          placeholder="Auto-detect schema\u2026"
          value={selectedSchema}
          onChange={onSchemaChange}
          options={Object.keys(schemas).sort().map((t) => ({ value: t, label: fmtSchema(t) }))}
          className="u-w-100pct"
          filterOption={(input, opt) => opt.label.toLowerCase().includes(input.toLowerCase())}
        />
      </div>

      {extractError && (
        <Alert type="error" message={extractError} showIcon className="u-mb-12" />
      )}

      {extractResult && (
        <div>
          <div className="u-mb-10">
            <Space size={6}>
              <Text type="secondary" className="u-fs-12">Detected type:</Text>
              <Tag color="blue">{fmtSchema(extractResult.document_type)}</Tag>
            </Space>
          </div>
          {extractResult.errors?.length > 0 && (
            <Alert type="warning" message={extractResult.errors.join(" \u00b7 ")} className="u-ui-55" />
          )}
          <Descriptions
            bordered
            size="small"
            column={1}
            className="u-ui-54"
            items={Object.entries(extractResult.data || {}).map(([k, v]) => ({
              key: k,
              label: <Text code className="u-fs-12">{k}</Text>,
              children:
                v !== null && v !== undefined ? (
                  <Text className="u-fs-13">{String(v)}</Text>
                ) : (
                  <Text type="secondary" className="u-fs-12">&mdash;</Text>
                ),
            }))}
          />
        </div>
      )}

      {!extractResult && !extractError && !extracting && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Select a schema and click Run Extraction"
          className="u-m-24px-0"
        />
      )}

      {extracting && (
        <div className="u-ui-53">
          <Space direction="vertical">
            <ExperimentOutlined className="u-ui-52" />
            <Text type="secondary">Running extraction\u2026</Text>
          </Space>
        </div>
      )}
    </Modal>
  );
}
