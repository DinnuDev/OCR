import {
  ApartmentOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Empty,
  message,
  Modal,
  Select,
  Space,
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

/* Stable line widths — avoid random values that change on re-render */
const LINE_WIDTHS = [88, 72, 95, 64, 80, 90, 68];

function ProcessingAnimation({ phase }) {
  const isRunning = phase === "running";
  return (
    <div className="wfrun-processing">
      <div className={`wfrun-doc-body${isRunning ? " is-running" : ""}`}>
        <div className="wfrun-doc-corner" />
        {LINE_WIDTHS.map((w, i) => (
          <div
            key={i}
            className="wfrun-doc-line"
            style={{ width: `${w}%`, animationDelay: `${i * 220}ms` }}
          />
        ))}
      </div>

      <div className="wfrun-phase-label">
        {phase === "extracting" && (
          <Space direction="vertical" align="center" size={2}>
            <Typography.Text strong style={{ fontSize: 14 }}>
              Extracting document fields
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Reading and parsing document content
            </Typography.Text>
          </Space>
        )}
        {phase === "running" && (
          <Space direction="vertical" align="center" size={2}>
            <Typography.Text strong style={{ fontSize: 14 }}>
              Executing workflow
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Running workflow steps and rules
            </Typography.Text>
          </Space>
        )}
      </div>

      <div className="wfrun-steps-row">
        <div
          className={`wfrun-step ${
            phase === "extracting" ? "wfrun-step-active" : "wfrun-step-done"
          }`}
        >
          <FileTextOutlined />
          <span>Extract</span>
        </div>
        <div
          className={`wfrun-step-connector${phase === "running" ? " is-done" : ""}`}
        />
        <div
          className={`wfrun-step ${
            phase === "running" ? "wfrun-step-active-purple" : "wfrun-step-pending"
          }`}
        >
          <ApartmentOutlined />
          <span>Execute</span>
        </div>
      </div>
    </div>
  );
}

export default function WorkflowRunModal({ open, doc, onClose }) {
  const [traceModal, traceContextHolder] = Modal.useModal();
  const [workflows, setWorkflows] = useState([]);
  const [wfLoading, setWfLoading] = useState(false);
  const [workflowId, setWorkflowId] = useState(null);
  const [phase, setPhase] = useState(null); // null | 'extracting' | 'running'
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!open || !doc) return;
    setWorkflowId(null);
    setResult(null);
    setPhase(null);

    setWfLoading(true);
    getWorkflows()
      .then((wfs) => setWorkflows(wfs.filter((w) => w.is_active)))
      .catch(() => message.error("Failed to load workflows"))
      .finally(() => setWfLoading(false));
  }, [open, doc]);

  const handleRun = async () => {
    if (!workflowId || !doc) return;
    setResult(null);

    /* Phase 1 — Extract document fields */
    setPhase("extracting");
    let data = {};
    try {
      const pp = await postProcessDocument(doc.id);
      const fields = pp.extracted_fields || pp.fields || {};
      data = Object.keys(fields).length ? fields : pp;
    } catch {
      try {
        const ocr = await getOCR(doc.id);
        data = { text: ocr.data?.text || "" };
      } catch {
        message.error("Failed to extract document data");
        setPhase(null);
        return;
      }
    }

    /* Phase 2 — Execute workflow with extracted data */
    setPhase("running");
    try {
      const res = await executeWorkflow({ workflow_id: workflowId, data });
      setResult(res);
    } catch (err) {
      message.error("Execution failed: " + err.message);
    } finally {
      setPhase(null);
    }
  };

  const handleClose = () => {
    if (phase) return; // block close while processing
    setResult(null);
    onClose();
  };

  const isProcessing = phase !== null;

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
            <Button onClick={handleClose} disabled={isProcessing}>
              Close
            </Button>
            <Button
              type="primary"
              icon={<PlayCircleOutlined />}
              loading={isProcessing}
              disabled={!workflowId || isProcessing}
              onClick={handleRun}
            >
              {isProcessing ? "Processing" : "Run Workflow"}
            </Button>
          </Space>
        </Space>
      }
      width={580}
      destroyOnClose
    >
      {traceContextHolder}
      {isProcessing ? (
        <ProcessingAnimation phase={phase} />
      ) : (
        <>
          <div className="u-mb-14">
            <Typography.Text type="secondary" className="u-ui-56">
              Workflow
            </Typography.Text>
            <Select
              loading={wfLoading}
              showSearch
              allowClear
              placeholder={
                wfLoading
                  ? "Loading workflows"
                  : workflows.length === 0 && !wfLoading
                  ? "No active workflows found"
                  : "Select a workflow"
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
                  traceModal.info({
                    title: "Execution Trace",
                    width: 700,
                    content: (
                      <pre className="wfrun-trace-pre">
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

          {!result && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Select a workflow and click Run Workflow to extract and execute"
              className="u-m-24px-0"
            />
          )}
        </>
      )}
    </Modal>
  );
}
