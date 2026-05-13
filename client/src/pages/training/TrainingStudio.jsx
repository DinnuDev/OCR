import {
  BookOutlined,
  CheckCircleOutlined,
  CheckSquareOutlined,
  CloseCircleOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  ExperimentOutlined,
  FileTextOutlined,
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
  Badge,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Modal,
  Progress,
  Row,
  Select,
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
} from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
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

const STEPS = ["Sessions", "Upload Documents", "Label & Annotate", "Train Model", "Results"];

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

/** Single checkbox/radio element row in the labeling panel */
function FormElementRow({ element, onChange }) {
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
          onChange={(e) => onChange({ ...element, label: e.target.value })}
          placeholder="Label text"
        />
      </Col>
      <Col flex="80px">
        <Switch
          size="small"
          checked={element.checked}
          checkedChildren="Checked"
          unCheckedChildren="Empty"
          onChange={(val) => onChange({ ...element, checked: val })}
        />
      </Col>
    </Row>
  );
}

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
  const [newRegexField, setNewRegexField] = useState("");
  const [newRegexPat, setNewRegexPat] = useState("");

  useEffect(() => {
    setLoading(true);
    getTrainingDocument(sessionId, doc.tdoc_id)
      .then((d) => {
        setFullDoc(d);
        // Pre-fill from existing labels
        const labels = d.labels || {};
        setDocType(d.document_type || "");
        setFields(labels.fields || {});
        setKeywords(labels.classifier_keywords || []);
        setRegexPatterns(labels.regex_patterns || {});

        // Merge form elements with any saved checkbox state
        const savedCbs = labels.checkboxes || [];
        const elements = (d.form_elements || []).flatMap(
          (page) => page.elements || []
        );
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

  const handleSave = async () => {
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
  };

  if (loading)
    return (
      <div style={{ textAlign: "center", padding: 40 }}>
        <Spin tip="Loading document…" />
      </div>
    );

  const ocr_text = fullDoc?.ocr_text || "";

  return (
    <div className="labeling-panel">
      {/* Document type */}
      <Card size="small" title={<><TagsOutlined /> Document Type</>} style={{ marginBottom: 12 }}>
        <Input
          placeholder='e.g. "invoice", "application_form", "bank_statement"'
          value={docType}
          onChange={(e) => setDocType(e.target.value)}
          prefix={<FileTextOutlined />}
        />
        <Text type="secondary" style={{ fontSize: 11, marginTop: 4, display: "block" }}>
          This trains the classifier so future documents are auto-identified.
        </Text>
      </Card>

      {/* OCR text preview */}
      <Card
        size="small"
        title={<><FileTextOutlined /> OCR Text</>}
        style={{ marginBottom: 12 }}
        extra={<Tag>{ocr_text.length} chars</Tag>}
      >
        <TextArea
          value={ocr_text}
          readOnly
          autoSize={{ minRows: 4, maxRows: 12 }}
          style={{ fontFamily: "monospace", fontSize: 12 }}
        />
      </Card>

      {/* Field labels */}
      <Card
        size="small"
        title={<><BookOutlined /> Field Labels</>}
        style={{ marginBottom: 12 }}
        extra={
          <Tooltip title="Add a field">
            <Button
              size="small"
              icon={<PlusOutlined />}
              onClick={() => {
                const name = prompt("Field name (e.g. invoice_number):");
                if (name?.trim()) setFields((f) => ({ ...f, [name.trim()]: "" }));
              }}
            />
          </Tooltip>
        }
      >
        {Object.keys(fields).length === 0 && (
          <Text type="secondary">
            No fields yet. Click + to add a field name and provide the correct value from the document.
          </Text>
        )}
        {Object.entries(fields).map(([fname, fval]) => (
          <Row key={fname} gutter={8} align="middle" style={{ marginBottom: 6 }}>
            <Col flex="140px">
              <Text code style={{ fontSize: 12 }}>{fname}</Text>
            </Col>
            <Col flex="auto">
              <Input
                size="small"
                value={fval || ""}
                placeholder={`Correct value for "${fname}"`}
                onChange={(e) => setFields((f) => ({ ...f, [fname]: e.target.value }))}
              />
            </Col>
            <Col flex="28px">
              <Button
                size="small"
                type="text"
                danger
                icon={<DeleteOutlined />}
                onClick={() =>
                  setFields((f) => {
                    const copy = { ...f };
                    delete copy[fname];
                    return copy;
                  })
                }
              />
            </Col>
          </Row>
        ))}
      </Card>

      {/* Checkbox / radio elements */}
      {checkboxes.length > 0 && (
        <Card
          size="small"
          title={<><CheckSquareOutlined /> Checkboxes &amp; Radio Buttons</>}
          style={{ marginBottom: 12 }}
        >
          <Text type="secondary" style={{ fontSize: 11, display: "block", marginBottom: 8 }}>
            Auto-detected from document layout. Correct the label and checked state.
          </Text>
          {checkboxes.map((el, idx) => (
            <FormElementRow
              key={idx}
              element={el}
              onChange={(updated) =>
                setCheckboxes((arr) => arr.map((e, i) => (i === idx ? updated : e)))
              }
            />
          ))}
        </Card>
      )}

      {/* Classifier keywords */}
      <Card
        size="small"
        title={<><TagsOutlined /> Classifier Keywords</>}
        style={{ marginBottom: 12 }}
      >
        <Text type="secondary" style={{ fontSize: 11, display: "block", marginBottom: 8 }}>
          Words that help identify this document type in future uploads.
        </Text>
        <Space wrap style={{ marginBottom: 8 }}>
          {keywords.map((kw) => (
            <Tag
              key={kw}
              closable
              onClose={() => setKeywords((ks) => ks.filter((k) => k !== kw))}
            >
              {kw}
            </Tag>
          ))}
        </Space>
        <Input.Group compact>
          <Input
            size="small"
            style={{ width: "calc(100% - 80px)" }}
            value={newKeyword}
            placeholder='e.g. "invoice number"'
            onChange={(e) => setNewKeyword(e.target.value)}
            onPressEnter={() => {
              if (newKeyword.trim() && !keywords.includes(newKeyword.trim())) {
                setKeywords((ks) => [...ks, newKeyword.trim()]);
                setNewKeyword("");
              }
            }}
          />
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => {
              if (newKeyword.trim() && !keywords.includes(newKeyword.trim())) {
                setKeywords((ks) => [...ks, newKeyword.trim()]);
                setNewKeyword("");
              }
            }}
          >
            Add
          </Button>
        </Input.Group>
      </Card>

      {/* Regex patterns */}
      <Card
        size="small"
        title={<><ExperimentOutlined /> Custom Regex Patterns</>}
        style={{ marginBottom: 12 }}
      >
        <Text type="secondary" style={{ fontSize: 11, display: "block", marginBottom: 8 }}>
          Provide a regex pattern for precise field extraction (e.g. invoice numbers, dates).
        </Text>
        {Object.entries(regexPatterns).map(([field, pat]) => (
          <Row key={field} gutter={8} align="middle" style={{ marginBottom: 6 }}>
            <Col flex="140px"><Text code style={{ fontSize: 12 }}>{field}</Text></Col>
            <Col flex="auto">
              <Input
                size="small"
                value={pat}
                placeholder="regex pattern"
                onChange={(e) =>
                  setRegexPatterns((r) => ({ ...r, [field]: e.target.value }))
                }
                style={{ fontFamily: "monospace" }}
              />
            </Col>
            <Col flex="28px">
              <Button
                size="small"
                type="text"
                danger
                icon={<DeleteOutlined />}
                onClick={() =>
                  setRegexPatterns((r) => {
                    const copy = { ...r };
                    delete copy[field];
                    return copy;
                  })
                }
              />
            </Col>
          </Row>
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
              placeholder='e.g. r"INV-\d+"'
              onChange={(e) => setNewRegexPat(e.target.value)}
              style={{ fontFamily: "monospace" }}
              onPressEnter={() => {
                if (newRegexField.trim() && newRegexPat.trim()) {
                  setRegexPatterns((r) => ({ ...r, [newRegexField.trim()]: newRegexPat.trim() }));
                  setNewRegexField("");
                  setNewRegexPat("");
                }
              }}
            />
          </Col>
          <Col flex="60px">
            <Button
              size="small"
              icon={<PlusOutlined />}
              onClick={() => {
                if (newRegexField.trim() && newRegexPat.trim()) {
                  setRegexPatterns((r) => ({ ...r, [newRegexField.trim()]: newRegexPat.trim() }));
                  setNewRegexField("");
                  setNewRegexPat("");
                }
              }}
            >
              Add
            </Button>
          </Col>
        </Row>
      </Card>

      <Button
        type="primary"
        icon={<SaveOutlined />}
        loading={saving}
        onClick={handleSave}
        block
      >
        Save Labels
      </Button>
    </div>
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
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [trainingStatus, setTrainingStatus] = useState(null);
  const [trainForm] = Form.useForm();
  const [sessionForm] = Form.useForm();
  const pollingRef = useRef(null);

  // Load sessions on mount
  useEffect(() => {
    loadSessions();
  }, []);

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
    try {
      const data = await listTrainingDocuments(sessionId);
      setDocuments(data);
    } catch {
      message.error("Failed to load documents");
    }
  };

  const handleSelectSession = async (session) => {
    setCurrentSession(session);
    await loadDocuments(session.session_id);
    // Skip to correct step based on session status
    if (session.status === "training" || session.status === "completed" || session.status === "failed") {
      setStep(3);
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

  const handleDocumentLabeled = (tdocId) => {
    setDocuments((docs) =>
      docs.map((d) => (d.tdoc_id === tdocId ? { ...d, status: "labeled" } : d))
    );
    setSelectedDoc(null);
  };

  const handleStartTraining = async (values) => {
    if (!currentSession) return;
    try {
      await startTraining(currentSession.session_id, {
        epochs: values.epochs,
        dropout: values.dropout / 100,
        minConfidence: values.min_confidence / 100,
        updateClassifier: values.update_classifier,
      });
      setTrainingStatus({ status: "training" });
      setStep(3);

      // Poll for status
      pollingRef.current = pollTrainingStatus(
        currentSession.session_id,
        (status) => setTrainingStatus(status),
      ).then(() => {
        loadSessions();
        loadDocuments(currentSession.session_id);
      }).catch((err) => {
        setTrainingStatus((s) => ({ ...s, status: "failed", error_message: err.message }));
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
        <Button type="link" onClick={() => handleSelectSession(row)}>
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
    { title: "Documents", dataIndex: "document_count", align: "center" },
    { title: "Labeled", dataIndex: "labeled_count", align: "center" },
    { title: "Created", dataIndex: "created_at", render: (d) => d?.slice(0, 16) },
  ];

  const docColumns = [
    {
      title: "File",
      dataIndex: "original_name",
      render: (name, row) => (
        <Button type="link" onClick={() => setSelectedDoc(row)}>
          {name}
        </Button>
      ),
    },
    { title: "Type", dataIndex: "document_type", render: (t) => t ? <Tag>{t}</Tag> : <Text type="secondary">—</Text> },
    { title: "Pages", dataIndex: "page_count", align: "center" },
    {
      title: "Status",
      dataIndex: "status",
      render: (s) =>
        s === "labeled" ? (
          <Tag color="green" icon={<CheckCircleOutlined />}>Labeled</Tag>
        ) : (
          <Tag color="orange">Pending</Tag>
        ),
    },
    {
      title: "",
      key: "action",
      render: (_, row) => (
        <Button size="small" type="primary" ghost onClick={() => setSelectedDoc(row)}>
          {row.status === "labeled" ? "Edit Labels" : "Label"}
        </Button>
      ),
    },
  ];

  const labeledCount = documents.filter((d) => d.status === "labeled").length;

  return (
    <div className="training-studio">
      <div className="training-header">
        <Title level={3} style={{ margin: 0 }}>
          <RobotOutlined style={{ marginRight: 8, color: "#1677ff" }} />
          Training Studio
        </Title>
        <Text type="secondary">
          Upload document examples, annotate fields and checkboxes, then train the extraction model.
        </Text>
      </div>

      <Steps
        current={step}
        items={STEPS.map((s) => ({ title: s }))}
        style={{ marginBottom: 24 }}
        onChange={setStep}
        size="small"
        responsive
      />

      {/* Step 0: Session list */}
      {step === 0 && (
        <Card
          title="Training Sessions"
          extra={
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setCreateModalOpen(true)}
            >
              New Session
            </Button>
          }
        >
          {loadingSessions ? (
            <div style={{ textAlign: "center", padding: 40 }}>
              <Spin />
            </div>
          ) : (
            <Table
              dataSource={sessions}
              columns={sessionColumns}
              rowKey="session_id"
              size="small"
              pagination={{ pageSize: 10 }}
              scroll={{ x: "max-content" }}
              locale={{ emptyText: "No sessions yet. Create one to start training." }}
            />
          )}
        </Card>
      )}

      {/* Step 1: Upload documents */}
      {step === 1 && currentSession && (
        <Row gutter={16}>
          <Col span={24} style={{ marginBottom: 12 }}>
            <Alert
              message={
                <>
                  Session: <strong>{currentSession.name}</strong>
                  {"  "}
                  <Tag color={STATUS_COLOR[currentSession.status]}>
                    {currentSession.status}
                  </Tag>
                </>
              }
              type="info"
              showIcon
              action={
                <Button size="small" onClick={() => setStep(2)} disabled={documents.length === 0}>
                  Go to Labeling →
                </Button>
              }
            />
          </Col>
          <Col xs={24} lg={10}>
            <Card title={<><CloudUploadOutlined /> Upload Documents</>} style={{ height: "100%" }}>
              <Upload.Dragger
                multiple
                showUploadList={false}
                beforeUpload={handleUpload}
                accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.bmp,.webp"
                disabled={uploading}
              >
                <p className="ant-upload-drag-icon">
                  <CloudUploadOutlined style={{ fontSize: 40, color: "#1677ff" }} />
                </p>
                <p className="ant-upload-text">Drag &amp; drop documents here</p>
                <p className="ant-upload-hint">
                  PDF, PNG, JPG, TIFF supported.
                  Documents are OCR'd immediately; checkboxes &amp; form elements are auto-detected.
                </p>
              </Upload.Dragger>

              {Object.entries(uploadProgress).map(([id, pct]) => (
                <Progress key={id} percent={pct} size="small" style={{ marginTop: 8 }} />
              ))}

              <Divider />
              <Text type="secondary" style={{ fontSize: 12 }}>
                <InfoCircleOutlined style={{ marginRight: 4 }} />
                Upload multiple documents of the same type together to improve classifier accuracy.
                Aim for at least 5 examples per document type.
              </Text>
            </Card>
          </Col>
          <Col xs={24} lg={14}>
            <Card
              title={<><FileTextOutlined /> Uploaded Documents ({documents.length})</>}
              extra={
                <Button
                  type="primary"
                  disabled={documents.length === 0}
                  onClick={() => setStep(2)}
                >
                  Label Documents →
                </Button>
              }
            >
              <Table
                dataSource={documents}
                columns={docColumns}
                rowKey="tdoc_id"
                size="small"
                pagination={false}
                scroll={{ x: "max-content", y: 320 }}
              />
            </Card>
          </Col>
        </Row>
      )}

      {/* Step 2: Label & Annotate */}
      {step === 2 && currentSession && (
        <Row gutter={16}>
          <Col xs={24} lg={10}>
            <Card
              title={<><FileTextOutlined /> Documents ({labeledCount}/{documents.length} labeled)</>}
              extra={
                <Space wrap>
                  <Button size="small" onClick={() => setStep(1)}>← Upload More</Button>
                  <Button
                    size="small"
                    type="primary"
                    disabled={labeledCount === 0}
                    onClick={() => setStep(3)}
                  >
                    Train →
                  </Button>
                </Space>
              }
            >
              <Progress
                percent={documents.length ? Math.round((labeledCount / documents.length) * 100) : 0}
                size="small"
                style={{ marginBottom: 12 }}
                strokeColor={labeledCount === documents.length ? "#52c41a" : "#1677ff"}
              />
              <Table
                dataSource={documents}
                columns={[
                  {
                    title: "File",
                    dataIndex: "original_name",
                    render: (name, row) => (
                      <Button
                        type={selectedDoc?.tdoc_id === row.tdoc_id ? "primary" : "link"}
                        size="small"
                        onClick={() => setSelectedDoc(row)}
                        style={{ maxWidth: 200, textAlign: "left" }}
                      >
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {name}
                        </span>
                      </Button>
                    ),
                  },
                  {
                    title: "Status",
                    dataIndex: "status",
                    width: 90,
                    render: (s) =>
                      s === "labeled" ? (
                        <CheckCircleOutlined style={{ color: "#52c41a" }} />
                      ) : (
                        <MinusCircleOutlined style={{ color: "#faad14" }} />
                      ),
                  },
                ]}
                rowKey="tdoc_id"
                size="small"
                pagination={false}
                scroll={{ x: "max-content", y: 400 }}
              />
            </Card>
          </Col>

          <Col xs={24} lg={14}>
            {selectedDoc ? (
              <Card
                title={`Labeling: ${selectedDoc.original_name}`}
                extra={
                  <Button size="small" type="text" onClick={() => setSelectedDoc(null)}>
                    ✕
                  </Button>
                }
              >
                <LabelingPanel
                  sessionId={currentSession.session_id}
                  doc={selectedDoc}
                  onSaved={handleDocumentLabeled}
                />
              </Card>
            ) : (
              <Card style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ textAlign: "center", color: "#bbb", padding: 40 }}>
                  <BookOutlined style={{ fontSize: 48 }} />
                  <div style={{ marginTop: 12 }}>Select a document from the left to label it</div>
                </div>
              </Card>
            )}
          </Col>
        </Row>
      )}

      {/* Step 3: Train Model */}
      {step === 3 && currentSession && (
        <Row gutter={16} justify="center">
          <Col xs={24} lg={14}>
            {trainingStatus?.status === "training" ? (
              <Card>
                <div style={{ textAlign: "center", padding: 40 }}>
                  <Spin
                    indicator={<LoadingOutlined style={{ fontSize: 48, color: "#1677ff" }} spin />}
                  />
                  <div style={{ marginTop: 16 }}>
                    <Title level={4}>Training in progress…</Title>
                    <Text type="secondary">
                      The model is learning from your labeled documents.
                      This may take a few minutes.
                    </Text>
                  </div>
                  <Progress
                    percent={60}
                    status="active"
                    style={{ marginTop: 24 }}
                    strokeColor={{ from: "#108ee9", to: "#87d068" }}
                  />
                </div>
              </Card>
            ) : trainingStatus?.status === "completed" ? (
              <Card>
                <div style={{ textAlign: "center", padding: 24 }}>
                  <CheckCircleOutlined style={{ fontSize: 52, color: "#52c41a" }} />
                  <Title level={4} style={{ marginTop: 12 }}>Training Complete!</Title>
                  <Text type="secondary">
                    The model has been updated with your labeled examples.
                    Future extractions will use the improved model.
                  </Text>
                </div>
                <Divider />
                <Button
                  type="primary"
                  block
                  onClick={() => setStep(4)}
                  icon={<CheckCircleOutlined />}
                >
                  View Results
                </Button>
              </Card>
            ) : trainingStatus?.status === "failed" ? (
              <Card>
                <Alert
                  type="error"
                  message="Training Failed"
                  description={trainingStatus.error_message || "An unknown error occurred."}
                  showIcon
                  style={{ marginBottom: 16 }}
                />
                <Button onClick={() => setTrainingStatus(null)} block>
                  Retry
                </Button>
              </Card>
            ) : (
              <Card title={<><RobotOutlined /> Configure &amp; Start Training</>}>
                <Alert
                  type="info"
                  showIcon
                  message={`Ready to train with ${labeledCount} labeled document${labeledCount !== 1 ? "s" : ""}`}
                  style={{ marginBottom: 16 }}
                />
                <Form
                  form={trainForm}
                  layout="vertical"
                  initialValues={{ epochs: 20, dropout: 30, min_confidence: 70, update_classifier: true }}
                  onFinish={handleStartTraining}
                >
                  <Row gutter={16}>
                    <Col xs={24} sm={12}>
                      <Form.Item
                        name="epochs"
                        label="Training Epochs"
                        tooltip="More epochs = better accuracy but slower training. 20 is a good starting point."
                      >
                        <InputNumber min={1} max={100} style={{ width: "100%" }} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12}>
                      <Form.Item
                        name="dropout"
                        label="Dropout %"
                        tooltip="Regularization. 30% prevents overfitting on small datasets."
                      >
                        <InputNumber min={0} max={90} style={{ width: "100%" }} addonAfter="%" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12}>
                      <Form.Item
                        name="min_confidence"
                        label="Min Confidence %"
                        tooltip="Only use existing extractions above this confidence as training examples."
                      >
                        <InputNumber min={0} max={100} style={{ width: "100%" }} addonAfter="%" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12}>
                      <Form.Item
                        name="update_classifier"
                        label="Update Document Classifier"
                        valuePropName="checked"
                        tooltip="Apply your classifier keywords to improve document type detection."
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Divider />

                  <Descriptions size="small" column={{ xs: 1, sm: 2 }} bordered style={{ marginBottom: 16 }}>
                    <Descriptions.Item label="Session">{currentSession.name}</Descriptions.Item>
                    <Descriptions.Item label="Documents">{documents.length}</Descriptions.Item>
                    <Descriptions.Item label="Labeled">{labeledCount}</Descriptions.Item>
                    <Descriptions.Item label="Status">
                      <Tag color={STATUS_COLOR[currentSession.status]}>
                        {currentSession.status}
                      </Tag>
                    </Descriptions.Item>
                  </Descriptions>

                  <Button
                    type="primary"
                    htmlType="submit"
                    icon={<RobotOutlined />}
                    block
                    size="large"
                    disabled={labeledCount === 0}
                  >
                    Start Training
                  </Button>
                </Form>
              </Card>
            )}
          </Col>
        </Row>
      )}

      {/* Step 4: Results */}
      {step === 4 && trainingStatus && (
        <Row gutter={16} justify="center">
          <Col xs={24} lg={16}>
            <Card title={<><CheckCircleOutlined style={{ color: "#52c41a" }} /> Training Results</>}>
              <Descriptions size="small" column={{ xs: 1, sm: 2 }} bordered style={{ marginBottom: 16 }}>
                <Descriptions.Item label="Session">{currentSession?.name}</Descriptions.Item>
                <Descriptions.Item label="Status">
                  <Tag color={STATUS_COLOR[trainingStatus.status]}>
                    {trainingStatus.status}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Documents Trained">
                  {trainingStatus.metrics?.labeled_documents ?? "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Training Examples">
                  {trainingStatus.metrics?.training_examples ?? "—"}
                </Descriptions.Item>
              </Descriptions>

              {trainingStatus.metrics?.ner && (
                <Collapse>
                  <Panel header="NER Model Metrics" key="ner">
                    <pre style={{ fontSize: 12, maxHeight: 300, overflow: "auto" }}>
                      {JSON.stringify(trainingStatus.metrics.ner, null, 2)}
                    </pre>
                  </Panel>
                </Collapse>
              )}

              <Divider />
              <Space>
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
                <Button
                  type="primary"
                  href="/accuracy"
                >
                  View Accuracy Dashboard →
                </Button>
              </Space>
            </Card>
          </Col>
        </Row>
      )}

      {/* Create Session Modal */}
      <Modal
        open={createModalOpen}
        title="Create Training Session"
        onOk={handleCreateSession}
        onCancel={() => {
          setCreateModalOpen(false);
          sessionForm.resetFields();
        }}
        okText="Create"
      >
        <Form form={sessionForm} layout="vertical">
          <Form.Item
            name="name"
            label="Session Name"
            rules={[{ required: true, message: "Please enter a session name" }]}
          >
            <Input placeholder='e.g. "Invoice Training — May 2026"' />
          </Form.Item>
          <Form.Item name="description" label="Description (optional)">
            <TextArea rows={3} placeholder="What kind of documents are you training on?" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
