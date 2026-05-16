import { ApartmentOutlined, PlayCircleOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Empty,
  Input,
  message,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import { useEffect, useState } from "react";
import { ModalTitle } from "../../components/common";
import {
  executeWorkflow,
  getOCR,
  getWorkflows,
  postProcessDocument,
} from "../../services/documentService";

export default function WorkflowRunModal({ open, doc, onClose }) {
  const [workflows, setWorkflows] = useState([]);
  const [wfLoading, setWfLoading] = useState(false);
  const [workflowId, setWorkflowId] = useState(null);
  const [input, setInput] = useState("{}");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [docLoading, setDocLoading] = useState(false);

  useEffect(() => {
    if (!open || !doc) return;
    setWorkflowId(null);
    setInput("{}");
    setResult(null);

    setWfLoading(true);
    getWorkflows()
      .then((wfs) => setWorkflows(wfs.filter((w) => w.is_active)))
      .catch(() => message.error("Failed to load workflows"))
      .finally(() => setWfLoading(false));

    setDocLoading(true);
    postProcessDocument(doc.id)
      .then((pp) => {
        const fields = pp.extracted_fields || pp.fields || {};
        setInput(JSON.stringify(Object.keys(fields).length ? fields : pp, null, 2));
      })
      .catch(() =>
        getOCR(doc.id)
          .then((ocr) => setInput(JSON.stringify({ text: ocr.data?.text || "" }, null, 2)))
          .catch(() => message.error("Failed to load document data"))
      )
      .finally(() => setDocLoading(false));
  }, [open, doc]);

  const handleRun = async () => {
    if (!workflowId || !doc) return;
    let data = {};
    try {
      data = JSON.parse(input);
    } catch {
      message.error("Invalid JSON in input data");
      return;
    }
    setRunning(true);
    setResult(null);
    try {
      const res = await executeWorkflow({ workflow_id: workflowId, data });
      setResult(res);
    } catch (err) {
      message.error("Execution failed: " + err.message);
    } finally {
      setRunning(false);
    }
  };

  const handleClose = () => {
    setResult(null);
    onClose();
  };

  const resultColor =
    result?.final_result === "approved" || result?.final_result === "approved_after_review"
      ? "success"
      : result?.final_result === "declined" || result?.final_result === "declined_after_review"
      ? "error"
      : result?.final_result
      ? "warning"
      : "processing";

  return (
    <Modal
      title={
        <ModalTitle
          icon={<ApartmentOutlined />}
          iconClass="purple"
          title="Run Workflow"
          subtitle={doc ? `\u2014 ${doc.name}` : undefined}
        />
      }
      open={open}
      onCancel={handleClose}
      footer={
        <Space className="u-ui-58">
          <div>
            {result && (
              <Space size={6}>
                <Tag color={resultColor}>
                  {result.final_result
                    ? result.final_result.replace(/_/g, " ").toUpperCase()
                    : (result.status || "completed").toUpperCase()}
                </Tag>
                {result.trace?.length > 0 && (
                  <Typography.Text type="secondary" className="u-fs-11">
                    {result.trace.length} step{result.trace.length !== 1 ? "s" : ""}
                  </Typography.Text>
                )}
              </Space>
            )}
          </div>
          <Space>
            <Button onClick={handleClose}>Close</Button>
            <Button
              type="primary"
              icon={<PlayCircleOutlined />}
              loading={running}
              disabled={!workflowId || docLoading}
              onClick={handleRun}
            >
              Run Workflow
            </Button>
          </Space>
        </Space>
      }
      width={640}
      destroyOnClose
    >
      <div className="u-mb-14">
        <Typography.Text type="secondary" className="u-ui-56">Workflow</Typography.Text>
        <Select
          loading={wfLoading}
          showSearch
          allowClear
          placeholder={
            wfLoading
              ? "Loading workflows\u2026"
              : workflows.length === 0 && !wfLoading
              ? "No active workflows found"
              : "Select a workflow\u2026"
          }
          value={workflowId || undefined}
          onChange={(id) => { setWorkflowId(id || null); setResult(null); }}
          options={workflows.map((w) => ({ value: w.id, label: w.name, docType: w.document_type }))}
          className="u-w-100pct"
          optionFilterProp="label"
          optionRender={(opt) => (
            <Space>
              <ApartmentOutlined />
              <span>{opt.data.label}</span>
              {opt.data.docType && <Tag className="u-fs-10">{opt.data.docType}</Tag>}
            </Space>
          )}
        />
      </div>

      <div className="u-mb-14">
        <Typography.Text type="secondary" className="u-ui-56">
          Input Data (extracted from document \u2014 editable)
        </Typography.Text>
        {docLoading ? (
          <div className="u-ui-53">
            <Spin size="small" />
            <Typography.Text type="secondary" className="u-ml-8">
              Extracting fields from document\u2026
            </Typography.Text>
          </div>
        ) : (
          <Input.TextArea
            rows={7}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='{"field": "value"}'
            style={{ fontFamily: "monospace", fontSize: 12 }}
          />
        )}
      </div>

      {result && (
        <div>
          <Alert
            type={resultColor === "processing" ? "info" : resultColor}
            message={
              <Space>
                <Typography.Text strong>
                  {result.final_result
                    ? result.final_result.replace(/_/g, " ").toUpperCase()
                    : (result.status || "Completed").toUpperCase()}
                </Typography.Text>
                <Tag>{result.status}</Tag>
              </Space>
            }
            showIcon
            className="u-mb-8"
          />
          <Button
            size="small"
            type="link"
            style={{ padding: 0 }}
            onClick={() =>
              Modal.info({
                title: "Execution Trace",
                width: 700,
                content: (
                  <pre style={{ fontSize: 12, maxHeight: 420, overflow: "auto" }}>
                    {JSON.stringify(result.trace, null, 2)}
                  </pre>
                ),
              })
            }
          >
            View full trace
          </Button>
        </div>
      )}

      {!result && !running && !docLoading && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Select a workflow and click Run Workflow"
          className="u-m-24px-0"
        />
      )}

      {running && (
        <div className="u-ui-53">
          <Space direction="vertical" align="center">
            <ApartmentOutlined className="u-ui-52" />
            <Typography.Text type="secondary">Running workflow\u2026</Typography.Text>
          </Space>
        </div>
      )}
    </Modal>
  );
}
