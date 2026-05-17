import {
  ArrowRightOutlined,
  BookOutlined,
  CheckCircleOutlined,
  CheckSquareOutlined,
  CloseCircleOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  ExperimentOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  InfoCircleOutlined,
  LoadingOutlined,
  MinusCircleOutlined,
  PlusOutlined,
  RobotOutlined,
  SaveOutlined,
  SyncOutlined,
  TagsOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  Descriptions,
  Divider,
  Form,
  Input,
  Modal,
  Progress,
  Row,
  Select,
  Skeleton,
  Space,
  Spin,
  Steps,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  Upload,
  message,
  notification,
} from "antd";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createSession,
  getTrainingDocument,
  listSessions,
  listTrainingDocuments,
  pollTrainingStatus,
  startTraining,
  submitLabels,
  uploadTrainingDocument,
} from "../../services/trainingService";
import "./TrainingStudio.css";

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;
const { Panel } = Collapse;

// ── constants ─────────────────────────────────────────────────────────────

const STEPS = ["Sessions", "Upload & Label", "Train"];

const TRAIN_PRESETS = {
  fast:     { label: "Fast",     desc: "~1 min · Good for quick tests",      epochs: 10, dropout: 0.3, minConfidence: 0.7 },
  balanced: { label: "Balanced", desc: "~3 min · Recommended for most uses",  epochs: 20, dropout: 0.3, minConfidence: 0.7 },
  thorough: { label: "Thorough", desc: "~10 min · Best accuracy, more data",  epochs: 50, dropout: 0.2, minConfidence: 0.6 },
};

const STATUS_COLOR = {
  labeling: "blue",
  training: "orange",
  completed: "green",
  failed: "red",
};

const STATUS_ICON = {
  labeling: <BookOutlined />,
  training: <SyncOutlined spin />,
  completed: <CheckCircleOutlined />,
  failed: <CloseCircleOutlined />,
};

// ── sub-components ─────────────────────────────────────────────────────────

/** Single checkbox/radio element row — memoized to avoid re-rendering all rows on each change */
const FormElementRow = React.memo(function FormElementRow({ element, idx, onChange }) {
  const handleLabelChange = useCallback(
    (e) => onChange(idx, { ...element, label: e.target.value }),
    [idx, element, onChange]
  );
  const handleCheckedChange = useCallback(
    (val) => onChange(idx, { ...element, checked: val }),
    [idx, element, onChange]
  );
  return (
    <Row align="middle" gutter={8} style={{ marginBottom: 6 }}>
      <Col flex="28px">
        <Tag color={element.type === "radio" ? "purple" : "blue"} style={{ fontSize: 11 }}>
          {element.type === "radio" ? "●" : "☐"}
        </Tag>
      </Col>
      <Col flex="auto">
        <Input
          size="small"
          value={element.label}
          onChange={handleLabelChange}
          placeholder="Label text"
        />
      </Col>
      <Col flex="80px">
        <Switch
          size="small"
          checked={element.checked}
          checkedChildren="Checked"
          unCheckedChildren="Empty"
          onChange={handleCheckedChange}
        />
      </Col>
    </Row>
  );
});

/** Single field row — memoized so typing in one field does not re-render all others */
const FieldRow = React.memo(function FieldRow({ fname, fval, onChange, onDelete }) {
  const handleChange = useCallback(
    (e) => onChange(fname, e.target.value),
    [fname, onChange]
  );
  const handleDelete = useCallback(() => onDelete(fname), [fname, onDelete]);
  return (
    <Row gutter={8} align="middle" style={{ marginBottom: 6 }}>
      <Col flex="140px">
        <Text code style={{ fontSize: 12 }}>{fname}</Text>
      </Col>
      <Col flex="auto">
        <Input
          size="small"
          value={fval || ""}
          placeholder={`Correct value for "${fname}"`}
          onChange={handleChange}
        />
      </Col>
      <Col flex="28px">
        <Button
          size="small"
          type="text"
          danger
          icon={<DeleteOutlined />}
          onClick={handleDelete}
        />
      </Col>
    </Row>
  );
});

/** Regex pattern row — memoized to avoid re-rendering all rows on each change */
const RegexRow = React.memo(function RegexRow({ field, pat, onChange, onDelete }) {
  const handleChange = useCallback((e) => onChange(field, e.target.value), [field, onChange]);
  const handleDelete = useCallback(() => onDelete(field), [field, onDelete]);
  return (
    <Row gutter={8} align="middle" style={{ marginBottom: 6 }}>
      <Col flex="140px"><Text code style={{ fontSize: 12 }}>{field}</Text></Col>
      <Col flex="auto">
        <Input
          size="small"
          value={pat}
          placeholder="regex pattern"
          onChange={handleChange}
          style={{ fontFamily: "monospace" }}
        />
      </Col>
      <Col flex="28px">
        <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={handleDelete} />
      </Col>
    </Row>
  );
});

/** Panel for labeling a single training document */
function LabelingPanel({ sessionId, doc, onSaved }) {
  const [fullDoc, setFullDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form state
  const [docType, setDocType] = useState(doc.document_type || "");
  const [fields, setFields] = useState({});
  const [checkboxes, setCheckboxes] = useState([]);
  const [keywords, setKeywords] = useState([]);
  const [regexPatterns, setRegexPatterns] = useState({});
  const [newKeyword, setNewKeyword] = useState("");
  const [newFieldName, setNewFieldName] = useState("");
  const [newRegexField, setNewRegexField] = useState("");
  const [newRegexPat, setNewRegexPat] = useState("");

  useEffect(() => {
    setLoading(true);
    getTrainingDocument(sessionId, doc.tdoc_id)
      .then((d) => {
        setFullDoc(d);
        const labels = d.labels || {};
        setDocType(d.document_type || "");
        setFields(labels.fields || {});
        setKeywords(labels.classifier_keywords || []);
        setRegexPatterns(labels.regex_patterns || {});

        const savedCbs = labels.checkboxes || [];
        const elements = (d.form_elements || []).flatMap((page) => page.elements || []);
        if (savedCbs.length > 0) {
          setCheckboxes(savedCbs);
        } else {
          setCheckboxes(
            elements.map((el, i) => ({
              id: i,
              type: el.type,
              checked: el.checked,
              label: el.label || "",
              x: el.x,
              y: el.y,
              page: el.page,
            }))
          );
        }
      })
      .catch(() => message.error("Failed to load document detail"))
      .finally(() => setLoading(false));
  }, [sessionId, doc.tdoc_id]);

  // Stable callbacks — prevent child memoized components from re-rendering
  const handleFieldChange = useCallback((fname, value) => {
    setFields((f) => ({ ...f, [fname]: value }));
  }, []);

  const handleFieldDelete = useCallback((fname) => {
    setFields((f) => {
      const copy = { ...f };
      delete copy[fname];
      return copy;
    });
  }, []);

  const handleCheckboxChange = useCallback((idx, updated) => {
    setCheckboxes((arr) => arr.map((e, i) => (i === idx ? updated : e)));
  }, []);

  const handleAddField = useCallback(() => {
    const name = newFieldName.trim();
    if (!name) return;
    setFields((f) => ({ ...f, [name]: "" }));
    setNewFieldName("");
  }, [newFieldName]);

  const handleAddKeyword = useCallback(() => {
    const kw = newKeyword.trim();
    if (!kw) return;
    setKeywords((ks) => (ks.includes(kw) ? ks : [...ks, kw]));
    setNewKeyword("");
  }, [newKeyword]);

  const handleRemoveKeyword = useCallback((kw) => {
    setKeywords((ks) => ks.filter((k) => k !== kw));
  }, []);

  const handleAddRegex = useCallback(() => {
    const f = newRegexField.trim();
    const p = newRegexPat.trim();
    if (!f || !p) return;
    setRegexPatterns((r) => ({ ...r, [f]: p }));
    setNewRegexField("");
    setNewRegexPat("");
  }, [newRegexField, newRegexPat]);

  const handleRegexPatChange = useCallback((field, value) => {
    setRegexPatterns((r) => ({ ...r, [field]: value }));
  }, []);

  const handleRegexDelete = useCallback((field) => {
    setRegexPatterns((r) => {
      const copy = { ...r };
      delete copy[field];
      return copy;
    });
  }, []);

  const handleSave = useCallback(async () => {
    if (!docType.trim()) {
      message.warning("Please enter a document type before saving.");
      return;
    }
    setSaving(true);
    try {
      await submitLabels(sessionId, doc.tdoc_id, {
        document_type: docType.trim(),
        fields,
        checkboxes,
        classifier_keywords: keywords,
        regex_patterns: regexPatterns,
      });
      message.success("Labels saved");
      onSaved(doc.tdoc_id);
    } catch (err) {
      message.error(err.message);
    } finally {
      setSaving(false);
    }
  }, [sessionId, doc.tdoc_id, docType, fields, checkboxes, keywords, regexPatterns, onSaved]);

  const fieldEntries = useMemo(() => Object.entries(fields), [fields]);
  const regexEntries = useMemo(() => Object.entries(regexPatterns), [regexPatterns]);

  if (loading)
    return (
      <div style={{ padding: "16px 0" }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    );

  const ocr_text = fullDoc?.ocr_text || "";

  return (
    <div className="labeling-panel">
      {/* 1. Document type — most important, shown prominently */}
      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ display: "block", marginBottom: 6 }}>
          <TagsOutlined style={{ marginRight: 6 }} />
          Document Type <Text type="danger">*</Text>
        </Text>
        <Input
          size="large"
          placeholder='e.g. "invoice", "application_form", "bank_statement"'
          value={docType}
          onChange={(e) => setDocType(e.target.value)}
          prefix={<FileTextOutlined style={{ color: "#8c8c8c" }} />}
        />
        <Text type="secondary" style={{ fontSize: 11, marginTop: 4, display: "block" }}>
          This teaches the model to auto-identify this document type in future uploads.
        </Text>
      </div>

      {/* 2. Field labels — the core labeling task */}
      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ display: "block", marginBottom: 6 }}>
          <BookOutlined style={{ marginRight: 6 }} />
          Field Values
          <Text type="secondary" style={{ fontWeight: 400, marginLeft: 8, fontSize: 12 }}>
            ({fieldEntries.length} field{fieldEntries.length !== 1 ? "s" : ""})
          </Text>
        </Text>
        {fieldEntries.length === 0 && (
          <Text type="secondary" style={{ display: "block", marginBottom: 8, fontSize: 13 }}>
            Add the fields this document contains and enter their correct values from the document text.
          </Text>
        )}
        {fieldEntries.map(([fname, fval]) => (
          <FieldRow
            key={fname}
            fname={fname}
            fval={fval}
            onChange={handleFieldChange}
            onDelete={handleFieldDelete}
          />
        ))}
        <Row gutter={8} style={{ marginTop: 8 }}>
          <Col flex="auto">
            <Input
              size="small"
              value={newFieldName}
              placeholder='Field name, e.g. "total_amount" or "policy_number"'
              onChange={(e) => setNewFieldName(e.target.value)}
              onPressEnter={handleAddField}
            />
          </Col>
          <Col flex="70px">
            <Button size="small" icon={<PlusOutlined />} onClick={handleAddField} disabled={!newFieldName.trim()} block>
              Add
            </Button>
          </Col>
        </Row>
      </div>

      {/* 3. Collapsible sections — advanced users only */}
      <Collapse size="small" style={{ marginBottom: 16 }}>
        <Collapse.Panel
          header={
            <Space>
              <FileTextOutlined />
              <span>View OCR Text</span>
              <Tag style={{ fontSize: 11 }}>{ocr_text.length} chars</Tag>
            </Space>
          }
          key="ocr"
        >
          <Text type="secondary" style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
            Reference the extracted text below to fill in the correct field values above.
          </Text>
          <textarea
            readOnly
            value={ocr_text}
            rows={8}
            style={{
              width: "100%",
              resize: "vertical",
              fontFamily: "monospace",
              fontSize: 12,
              padding: "6px 8px",
              border: "1px solid #d9d9d9",
              borderRadius: 4,
              background: "transparent",
              color: "inherit",
              overflowY: "auto",
              boxSizing: "border-box",
            }}
          />
        </Collapse.Panel>

        <Collapse.Panel
          header={
            <Space>
              <ExperimentOutlined />
              <span>Advanced Options</span>
              <Text type="secondary" style={{ fontSize: 11 }}>
                checkboxes, keywords &amp; regex patterns
              </Text>
            </Space>
          }
          key="advanced"
        >
          {/* Checkboxes */}
          {checkboxes.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <Text strong style={{ display: "block", marginBottom: 6, fontSize: 13 }}>
                <CheckSquareOutlined style={{ marginRight: 6 }} />
                Checkboxes &amp; Radio Buttons ({checkboxes.length} detected)
              </Text>
              <Text type="secondary" style={{ fontSize: 11, display: "block", marginBottom: 8 }}>
                Correct the label text and checked state for each auto-detected element.
              </Text>
              {checkboxes.map((el, idx) => (
                <FormElementRow
                  key={el.id ?? idx}
                  element={el}
                  idx={idx}
                  onChange={handleCheckboxChange}
                />
              ))}
            </div>
          )}

          {/* Classifier keywords */}
          <div style={{ marginBottom: 16 }}>
            <Text strong style={{ display: "block", marginBottom: 6, fontSize: 13 }}>
              <TagsOutlined style={{ marginRight: 6 }} />
              Classifier Keywords
            </Text>
            <Text type="secondary" style={{ fontSize: 11, display: "block", marginBottom: 8 }}>
              Words that help the classifier identify this document type in future uploads.
            </Text>
            <Space wrap style={{ marginBottom: 8 }}>
              {keywords.map((kw) => (
                <Tag key={kw} closable onClose={() => handleRemoveKeyword(kw)}>
                  {kw}
                </Tag>
              ))}
            </Space>
            <Row gutter={8}>
              <Col flex="auto">
                <Input
                  size="small"
                  value={newKeyword}
                  placeholder='e.g. "invoice number"'
                  onChange={(e) => setNewKeyword(e.target.value)}
                  onPressEnter={handleAddKeyword}
                />
              </Col>
              <Col flex="60px">
                <Button size="small" icon={<PlusOutlined />} onClick={handleAddKeyword} disabled={!newKeyword.trim()} block>
                  Add
                </Button>
              </Col>
            </Row>
          </div>

          {/* Regex patterns */}
          <div>
            <Text strong style={{ display: "block", marginBottom: 6, fontSize: 13 }}>
              <ExperimentOutlined style={{ marginRight: 6 }} />
              Custom Regex Patterns
            </Text>
            <Text type="secondary" style={{ fontSize: 11, display: "block", marginBottom: 8 }}>
              Override extraction with a regex for precise fields like invoice numbers or dates.
            </Text>
            {regexEntries.map(([field, pat]) => (
              <RegexRow
                key={field}
                field={field}
                pat={pat}
                onChange={handleRegexPatChange}
                onDelete={handleRegexDelete}
              />
            ))}
            <Row gutter={8} style={{ marginTop: 6 }}>
              <Col flex="140px">
                <Input
                  size="small"
                  value={newRegexField}
                  placeholder="field name"
                  onChange={(e) => setNewRegexField(e.target.value)}
                />
              </Col>
              <Col flex="auto">
                <Input
                  size="small"
                  value={newRegexPat}
                  placeholder='e.g. INV-\d+'
                  onChange={(e) => setNewRegexPat(e.target.value)}
                  style={{ fontFamily: "monospace" }}
                  onPressEnter={handleAddRegex}
                />
              </Col>
              <Col flex="60px">
                <Button
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={handleAddRegex}
                  disabled={!newRegexField.trim() || !newRegexPat.trim()}
                  block
                >
                  Add
                </Button>
              </Col>
            </Row>
          </div>
        </Collapse.Panel>
      </Collapse>

      <Button
        type="primary"
        icon={<SaveOutlined />}
        loading={saving}
        onClick={handleSave}
        block
        size="large"
      >
        Save Labels
      </Button>
    </div>
  );
}

// ── TrainConfigCard ────────────────────────────────────────────────────────

function TrainConfigCard({ currentSession, labeledCount, docCount, trainPreset, setTrainPreset, onStart, onBack }) {
  const [updateClassifier, setUpdateClassifier] = useState(true);

  return (
    <Card title={<Space><RobotOutlined /><span>Start Training</span></Space>}>
      {labeledCount === 0 ? (
        <Alert
          type="warning"
          showIcon
          message="No labeled documents yet"
          description="Go back and label at least one document before training."
          style={{ marginBottom: 20 }}
          action={<Button size="small" onClick={onBack}>← Back to Labeling</Button>}
        />
      ) : (
        <Alert
          type="success"
          showIcon
          message={`Ready — ${labeledCount} labeled document${labeledCount !== 1 ? "s" : ""} out of ${docCount}`}
          style={{ marginBottom: 20 }}
        />
      )}

      <Text strong style={{ display: "block", marginBottom: 10 }}>Choose training speed</Text>
      <Row gutter={12} style={{ marginBottom: 20 }}>
        {Object.entries(TRAIN_PRESETS).map(([key, preset]) => (
          <Col xs={24} sm={8} key={key}>
            <div
              onClick={() => setTrainPreset(key)}
              style={{
                padding: "14px 10px",
                border: `2px solid ${trainPreset === key ? "#1677ff" : "#d9d9d9"}`,
                borderRadius: 8,
                cursor: "pointer",
                textAlign: "center",
                background: trainPreset === key ? "#e6f4ff" : "transparent",
                transition: "border-color 0.15s, background 0.15s",
                userSelect: "none",
                marginBottom: 8,
              }}
            >
              <Text strong style={{ color: trainPreset === key ? "#1677ff" : "inherit", fontSize: 15 }}>
                {preset.label}
              </Text>
              <div style={{ fontSize: 12, color: "#8c8c8c", marginTop: 4 }}>{preset.desc}</div>
            </div>
          </Col>
        ))}
      </Row>

      <div style={{ marginBottom: 20 }}>
        <Checkbox checked={updateClassifier} onChange={(e) => setUpdateClassifier(e.target.checked)}>
          Also update the document classifier
          <Tooltip title="Uses your classifier keywords to improve automatic detection of document types in future uploads.">
            <InfoCircleOutlined style={{ marginLeft: 6, color: "#8c8c8c" }} />
          </Tooltip>
        </Checkbox>
      </div>

      <Descriptions size="small" column={{ xs: 1, sm: 3 }} style={{ marginBottom: 20 }}>
        <Descriptions.Item label="Session">{currentSession.name}</Descriptions.Item>
        <Descriptions.Item label="Labeled">{labeledCount}</Descriptions.Item>
        <Descriptions.Item label="Epochs">{TRAIN_PRESETS[trainPreset].epochs}</Descriptions.Item>
      </Descriptions>

      <Button
        type="primary"
        icon={<RobotOutlined />}
        block
        size="large"
        disabled={labeledCount === 0}
        onClick={() => onStart(updateClassifier)}
      >
        Start Training
      </Button>
    </Card>
  );
}

// ── main page ──────────────────────────────────────────────────────────────

export default function TrainingStudio() {
  const [step, setStep] = useState(0);
  const [sessions, setSessions] = useState([]);
  const [currentSession, setCurrentSession] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({});
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [trainingStatus, setTrainingStatus] = useState(null);
  const [trainingProgress, setTrainingProgress] = useState(0);
  const [trainPreset, setTrainPreset] = useState("balanced");
  const [sessionForm] = Form.useForm();
  const pollingRef = useRef(null);
  const progressTimerRef = useRef(null);
  const isActiveTrainingRef = useRef(false);

  // Load sessions on mount
  useEffect(() => {
    loadSessions();
  }, []);

  // Animate progress bar while training is active
  useEffect(() => {
    if (trainingStatus?.status === "training") {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = setInterval(() => {
        setTrainingProgress((p) => (p >= 88 ? 88 : p + 2));
      }, 3000);
    } else {
      clearInterval(progressTimerRef.current);
    }
    return () => clearInterval(progressTimerRef.current);
  }, [trainingStatus?.status]);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const data = await listSessions();
      setSessions(data);
    } catch {
      message.error("Failed to load training sessions");
    } finally {
      setLoadingSessions(false);
    }
  };

  const loadDocuments = async (sessionId) => {
    setLoadingDocs(true);
    try {
      const data = await listTrainingDocuments(sessionId);
      setDocuments(data);
    } catch {
      message.error("Failed to load documents");
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleSelectSession = async (session) => {
    setCurrentSession(session);
    await loadDocuments(session.session_id);
    // Skip to correct step based on session status
    if (session.status === "training" || session.status === "completed" || session.status === "failed") {
      setStep(2);
      setTrainingStatus({ status: session.status, metrics: session.metrics });
    } else {
      setStep(1);
    }
  };

  const handleCreateSession = async () => {
    const values = await sessionForm.validateFields().catch(() => null);
    if (!values) return;
    try {
      const session = await createSession(values);
      setSessions((s) => [session, ...s]);
      setCurrentSession(session);
      setDocuments([]);
      setCreateModalOpen(false);
      sessionForm.resetFields();
      setStep(1);
      message.success("Session created");
    } catch (err) {
      message.error(err.message);
    }
  };

  const handleUpload = useCallback(
    async (file) => {
      if (!currentSession) return false;
      setUploading(true);
      const tempId = `upload-${Date.now()}`;
      setUploadProgress((p) => ({ ...p, [tempId]: 0 }));
      try {
        const doc = await uploadTrainingDocument(
          currentSession.session_id,
          file,
          (pct) => setUploadProgress((p) => ({ ...p, [tempId]: pct }))
        );
        setDocuments((d) => [doc, ...d]);
        message.success(`${file.name} uploaded and OCR'd`);
      } catch (err) {
        message.error(err.message);
      } finally {
        setUploading(false);
        setUploadProgress((p) => {
          const copy = { ...p };
          delete copy[tempId];
          return copy;
        });
      }
      return false; // Prevent default antd upload
    },
    [currentSession]
  );

  const handleDocumentLabeled = useCallback((tdocId) => {
    setDocuments((docs) => {
      const updated = docs.map((d) => (d.tdoc_id === tdocId ? { ...d, status: "labeled" } : d));
      // Auto-advance to next unlabeled document
      const next = updated.find((d) => d.tdoc_id !== tdocId && d.status !== "labeled");
      setSelectedDoc(next || null);
      return updated;
    });
  }, []);

  const handleStartTraining = async (updateClassifier = true) => {
    if (!currentSession) return;
    const preset = TRAIN_PRESETS[trainPreset];
    try {
      await startTraining(currentSession.session_id, {
        epochs: preset.epochs,
        dropout: preset.dropout,
        minConfidence: preset.minConfidence,
        updateClassifier,
      });
      setTrainingStatus({ status: "training" });
      setTrainingProgress(5);
      isActiveTrainingRef.current = true;
      setStep(2);
      notification.info({
        key: "training-run",
        message: "Training Started",
        description: `Model training has begun for "${currentSession.name}". This may take a few minutes.`,
        placement: "topRight",
        duration: 4,
        icon: <RobotOutlined style={{ color: "#1677ff" }} />,
      });

      // Poll for status
      pollingRef.current = pollTrainingStatus(
        currentSession.session_id,
        (status) => setTrainingStatus(status),
      ).then(() => {
        if (isActiveTrainingRef.current) {
          setTrainingProgress(100);
          notification.success({
            key: "training-run",
            message: "Training Complete!",
            description: `Session "${currentSession.name}" finished training successfully. The model has been updated.`,
            placement: "topRight",
            duration: 0,
            icon: <CheckCircleOutlined style={{ color: "#52c41a" }} />,
          });
          isActiveTrainingRef.current = false;
        }
        loadSessions();
        loadDocuments(currentSession.session_id);
      }).catch((err) => {
        setTrainingStatus((s) => ({ ...s, status: "failed", error_message: err.message }));
        if (isActiveTrainingRef.current) {
          notification.error({
            key: "training-run",
            message: "Training Failed",
            description: err.message || "An unknown error occurred during training.",
            placement: "topRight",
            duration: 0,
          });
          isActiveTrainingRef.current = false;
        }
      });
    } catch (err) {
      message.error(err.message);
    }
  };

  // ── render ──────────────────────────────────────────────────────────────

  const sessionColumns = [
    {
      title: "Name",
      dataIndex: "name",
      render: (name, row) => (
        <Button type="link" onClick={() => handleSelectSession(row)} style={{ padding: 0 }}>
          {name}
        </Button>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s) => (
        <Tag color={STATUS_COLOR[s] || "default"} icon={STATUS_ICON[s]}>
          {s}
        </Tag>
      ),
    },
    {
      title: "Progress",
      key: "progress",
      render: (_, row) =>
        row.document_count > 0 ? (
          <Space size={6}>
            <Text style={{ fontSize: 12 }}>{row.labeled_count}/{row.document_count}</Text>
            <Progress
              percent={Math.round((row.labeled_count / row.document_count) * 100)}
              size="small"
              showInfo={false}
              style={{ width: 64, margin: 0 }}
            />
          </Space>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>No docs</Text>
        ),
    },
    { title: "Created", dataIndex: "created_at", render: (d) => d?.slice(0, 10) },
    {
      title: "",
      key: "open",
      render: (_, row) => (
        <Button size="small" type="primary" ghost onClick={() => handleSelectSession(row)}>
          Open →
        </Button>
      ),
    },
  ];

  const labeledCount = documents.filter((d) => d.status === "labeled").length;

  // Context bar for steps 1 and 2
  const sessionBar = currentSession ? (
    <Alert
      style={{ marginBottom: 16 }}
      message={
        <Space wrap>
          <Text strong>{currentSession.name}</Text>
          <Tag color={STATUS_COLOR[currentSession.status]}>{currentSession.status}</Tag>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {documents.length} doc{documents.length !== 1 ? "s" : ""}
            {labeledCount > 0 ? ` · ${labeledCount} labeled` : ""}
          </Text>
        </Space>
      }
      type="info"
      showIcon
      action={
        <Space size={4}>
          <Button size="small" onClick={() => setStep(0)}>← All Sessions</Button>
          {step === 1 && labeledCount > 0 && (
            <Button size="small" type="primary" onClick={() => setStep(2)}>
              Train Model →
            </Button>
          )}
          {step === 2 && !trainingStatus && (
            <Button size="small" onClick={() => setStep(1)}>← Back to Labeling</Button>
          )}
        </Space>
      }
    />
  ) : null;

  return (
    <div className="training-studio">
      <div className="training-header">
        <Title level={3} style={{ margin: 0 }}>
          <RobotOutlined style={{ marginRight: 8, color: "#1677ff" }} />
          Training Studio
        </Title>
        <Text type="secondary">
          Upload document examples, label the important fields, then train the OCR model to extract them automatically.
        </Text>
      </div>

      <Steps
        current={step}
        items={STEPS.map((s, i) => ({
          title: s,
          disabled: i > 0 && !currentSession,
        }))}
        style={{ marginBottom: 24 }}
        onChange={(s) => { if (s === 0 || currentSession) setStep(s); }}
        size="small"
        responsive
      />

      {/* ── Step 0: Sessions ── */}
      {step === 0 && (
        <Card
          title={
            <Space>
              <FolderOpenOutlined />
              <span>Training Sessions</span>
              {sessions.length > 0 && <Tag>{sessions.length}</Tag>}
            </Space>
          }
          extra={
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModalOpen(true)}>
              New Session
            </Button>
          }
        >
          {loadingSessions ? (
            <Skeleton active paragraph={{ rows: 5 }} />
          ) : (
            <Table
              dataSource={sessions}
              columns={sessionColumns}
              rowKey="session_id"
              size="small"
              pagination={{ pageSize: 10, showSizeChanger: true }}
              scroll={{ x: "max-content" }}
              locale={{
                emptyText: (
                  <div style={{ padding: "32px 0", textAlign: "center" }}>
                    <RobotOutlined style={{ fontSize: 40, color: "#d9d9d9", display: "block", marginBottom: 12 }} />
                    <div style={{ color: "#8c8c8c", marginBottom: 12 }}>No sessions yet</div>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModalOpen(true)}>
                      Create your first session
                    </Button>
                  </div>
                ),
              }}
            />
          )}
        </Card>
      )}

      {/* ── Step 1: Upload & Label ── */}
      {step === 1 && currentSession && (
        <>
          {sessionBar}
          <Row gutter={[16, 16]}>
            {/* Left: upload + document list */}
            <Col xs={24} lg={9}>
              <Card
                size="small"
                title={
                  <Space>
                    <CloudUploadOutlined />
                    <span>Documents</span>
                    <Tag>{documents.length}</Tag>
                  </Space>
                }
                bodyStyle={{ padding: 0 }}
              >
                {/* Compact upload dragger */}
                <div style={{ padding: "12px 16px", borderBottom: "1px solid #f0f0f0" }}>
                  <Upload.Dragger
                    multiple
                    showUploadList={false}
                    beforeUpload={handleUpload}
                    accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.bmp,.webp"
                    disabled={uploading}
                  >
                    <div style={{ padding: "10px 0" }}>
                      <CloudUploadOutlined style={{ fontSize: 24, color: "#1677ff" }} />
                      <p style={{ margin: "4px 0 0", fontSize: 13 }}>Drop files here or click to upload</p>
                      <p style={{ margin: 0, fontSize: 11, color: "#8c8c8c" }}>PDF, PNG, JPG, TIFF supported</p>
                    </div>
                  </Upload.Dragger>
                  {Object.entries(uploadProgress).map(([id, pct]) => (
                    <Progress key={id} percent={pct} size="small" style={{ marginTop: 6 }} />
                  ))}
                </div>

                {/* Document list */}
                {loadingDocs ? (
                  <div style={{ padding: 16 }}>
                    <Skeleton active paragraph={{ rows: 4 }} />
                  </div>
                ) : documents.length === 0 ? (
                  <div style={{ padding: "28px 16px", textAlign: "center", color: "#bbb" }}>
                    <FileTextOutlined style={{ fontSize: 28, display: "block", marginBottom: 8 }} />
                    <div style={{ fontSize: 13 }}>Upload documents above to get started</div>
                  </div>
                ) : (
                  <div style={{ maxHeight: 360, overflowY: "auto" }}>
                    {documents.map((doc) => (
                      <div
                        key={doc.tdoc_id}
                        onClick={() => setSelectedDoc(doc)}
                        style={{
                          padding: "8px 14px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          borderBottom: "1px solid #f0f0f0",
                          background: selectedDoc?.tdoc_id === doc.tdoc_id ? "#e6f4ff" : "transparent",
                        }}
                      >
                        {doc.status === "labeled"
                          ? <CheckCircleOutlined style={{ color: "#52c41a", flexShrink: 0 }} />
                          : <MinusCircleOutlined style={{ color: "#faad14", flexShrink: 0 }} />
                        }
                        <span style={{
                          flex: 1,
                          fontSize: 13,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          fontWeight: selectedDoc?.tdoc_id === doc.tdoc_id ? 600 : 400,
                        }}>
                          {doc.original_name}
                        </span>
                        {doc.document_type && (
                          <Tag style={{ fontSize: 11, flexShrink: 0, margin: 0 }}>{doc.document_type}</Tag>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Progress + Train CTA */}
                {documents.length > 0 && (
                  <div style={{ padding: "10px 14px", borderTop: "1px solid #f0f0f0" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <Text style={{ fontSize: 12 }}>Labeled</Text>
                      <Text style={{ fontSize: 12 }}>{labeledCount} / {documents.length}</Text>
                    </div>
                    <Progress
                      percent={Math.round((labeledCount / documents.length) * 100)}
                      size="small"
                      showInfo={false}
                      strokeColor={labeledCount === documents.length ? "#52c41a" : "#1677ff"}
                    />
                    <Button
                      type="primary"
                      size="small"
                      block
                      icon={<ArrowRightOutlined />}
                      style={{ marginTop: 8 }}
                      disabled={labeledCount === 0}
                      onClick={() => setStep(2)}
                    >
                      {labeledCount === 0 ? "Label documents to continue" : `Train with ${labeledCount} labeled →`}
                    </Button>
                  </div>
                )}
              </Card>
            </Col>

            {/* Right: Labeling panel */}
            <Col xs={24} lg={15}>
              {selectedDoc ? (
                <Card
                  title={
                    <Space>
                      <FileTextOutlined />
                      <span style={{
                        maxWidth: 240,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        display: "inline-block",
                        verticalAlign: "middle",
                      }}>
                        {selectedDoc.original_name}
                      </span>
                    </Space>
                  }
                  extra={
                    <Space size={4}>
                      <Tag color={selectedDoc.status === "labeled" ? "green" : "orange"}>
                        {selectedDoc.status === "labeled" ? "✓ Labeled" : "Pending"}
                      </Tag>
                      <Button size="small" type="text" onClick={() => setSelectedDoc(null)}>✕</Button>
                    </Space>
                  }
                >
                  <LabelingPanel
                    key={selectedDoc.tdoc_id}
                    sessionId={currentSession.session_id}
                    doc={selectedDoc}
                    onSaved={handleDocumentLabeled}
                  />
                </Card>
              ) : (
                <Card style={{ minHeight: 340 }}>
                  <div style={{ textAlign: "center", padding: "40px 24px", color: "#bbb" }}>
                    <BookOutlined style={{ fontSize: 48, display: "block", marginBottom: 16 }} />
                    <Title level={5} style={{ color: "#8c8c8c", marginBottom: 8 }}>
                      Select a document to label it
                    </Title>
                    <Paragraph type="secondary" style={{ maxWidth: 320, margin: "0 auto" }}>
                      Click any document on the left. Set the document type and fill in the correct field
                      values — this teaches the model what to extract.
                    </Paragraph>
                    <Text type="secondary" style={{ display: "block", marginTop: 16, fontSize: 12 }}>
                      Tip: label 3–5 examples per document type for reliable extraction.
                    </Text>
                  </div>
                </Card>
              )}
            </Col>
          </Row>
        </>
      )}

      {/* ── Step 2: Train ── */}
      {step === 2 && currentSession && (
        <>
          {!trainingStatus && sessionBar}
          <Row gutter={16} justify="center">
            <Col xs={24} lg={16}>
              {!trainingStatus && (
                <TrainConfigCard
                  currentSession={currentSession}
                  labeledCount={labeledCount}
                  docCount={documents.length}
                  trainPreset={trainPreset}
                  setTrainPreset={setTrainPreset}
                  onStart={handleStartTraining}
                  onBack={() => setStep(1)}
                />
              )}

              {trainingStatus?.status === "training" && (
                <Card>
                  <div style={{ textAlign: "center", padding: 40 }}>
                    <Spin indicator={<LoadingOutlined style={{ fontSize: 48, color: "#1677ff" }} spin />} />
                    <Title level={4} style={{ marginTop: 16 }}>Training in progress…</Title>
                    <Text type="secondary">
                      The model is learning from your labeled documents. This may take a few minutes.
                    </Text>
                    {trainingStatus.labeled_count != null && (
                      <Text type="secondary" style={{ display: "block", marginTop: 8, fontSize: 12 }}>
                        {trainingStatus.labeled_count} labeled · {trainingStatus.document_count ?? "?"} total
                      </Text>
                    )}
                    <Progress
                      percent={trainingProgress}
                      status="active"
                      style={{ marginTop: 24 }}
                      strokeColor={{ from: "#108ee9", to: "#87d068" }}
                    />
                  </div>
                </Card>
              )}

              {trainingStatus?.status === "completed" && (
                <Card>
                  <div style={{ textAlign: "center", padding: "24px 0 16px" }}>
                    <CheckCircleOutlined style={{ fontSize: 52, color: "#52c41a" }} />
                    <Title level={4} style={{ marginTop: 12 }}>Training Complete!</Title>
                    <Text type="secondary">
                      The model has been updated. Future extractions will use the improved model.
                    </Text>
                  </div>
                  {trainingStatus.metrics && (
                    <>
                      <Divider />
                      <Descriptions size="small" column={{ xs: 1, sm: 2 }} bordered style={{ marginBottom: 12 }}>
                        <Descriptions.Item label="Documents trained">
                          {trainingStatus.metrics.labeled_documents ?? "—"}
                        </Descriptions.Item>
                        <Descriptions.Item label="Training examples">
                          {trainingStatus.metrics.training_examples ?? "—"}
                        </Descriptions.Item>
                      </Descriptions>
                      {trainingStatus.metrics.ner && (
                        <Collapse size="small" style={{ marginBottom: 12 }}>
                          <Collapse.Panel header="NER model metrics (advanced)" key="ner">
                            <pre style={{ fontSize: 12, maxHeight: 200, overflow: "auto", margin: 0 }}>
                              {JSON.stringify(trainingStatus.metrics.ner, null, 2)}
                            </pre>
                          </Collapse.Panel>
                        </Collapse>
                      )}
                    </>
                  )}
                  <Divider />
                  <Space wrap>
                    <Button
                      icon={<PlusOutlined />}
                      onClick={() => {
                        setTrainingStatus(null);
                        setCurrentSession(null);
                        setDocuments([]);
                        setStep(0);
                        loadSessions();
                      }}
                    >
                      New Session
                    </Button>
                    <Button type="primary" href="/accuracy">
                      View Accuracy Dashboard →
                    </Button>
                  </Space>
                </Card>
              )}

              {trainingStatus?.status === "failed" && (
                <Card>
                  <Alert
                    type="error"
                    message="Training Failed"
                    description={trainingStatus.error_message || "An unknown error occurred."}
                    showIcon
                    style={{ marginBottom: 16 }}
                  />
                  <Space>
                    <Button onClick={() => setTrainingStatus(null)} icon={<SyncOutlined />}>Retry</Button>
                    <Button onClick={() => setStep(1)}>← Back to Labeling</Button>
                  </Space>
                </Card>
              )}
            </Col>
          </Row>
        </>
      )}

      {/* Create Session Modal */}
      <Modal
        open={createModalOpen}
        title={<Space><PlusOutlined /><span>New Training Session</span></Space>}
        onOk={handleCreateSession}
        onCancel={() => { setCreateModalOpen(false); sessionForm.resetFields(); }}
        okText="Create Session"
        width={480}
      >
        <Alert
          type="info"
          showIcon
          message="A session groups a set of document examples used to train the model together."
          style={{ marginBottom: 16 }}
        />
        <Form form={sessionForm} layout="vertical">
          <Form.Item
            name="name"
            label="Session Name"
            rules={[{ required: true, message: "Please enter a session name" }]}
          >
            <Input placeholder='e.g. "Invoice Training — May 2026"' autoFocus />
          </Form.Item>
          <Form.Item name="description" label="Description (optional)">
            <TextArea rows={2} placeholder="What kind of documents are you training on?" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

