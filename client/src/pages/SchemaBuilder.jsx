import {
  ApartmentOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExperimentOutlined,
  FileTextOutlined,
  KeyOutlined,
  LeftOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  SaveOutlined,
  SearchOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Col,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  message,
  Modal,
  Popconfirm,
  Row,
  Select,
  Skeleton,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteSchema,
  getDocuments,
  getSchemas,
  postProcessDocument,
  reloadSchemas,
  saveSchema,
} from "../services/documentService";
import "./SchemaBuilder.css";

const { Title, Text } = Typography;

// ── Constants ──────────────────────────────────────────────────────────────────

const FIELD_TYPES = [
  { value: "string", label: "String" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
];

const EMPTY_FIELD = {
  name: "",
  type: "string",
  required: false,
  aliases: [],
  regex: "",
  pattern: "",
};

const TYPE_COLOR = { number: "blue", date: "green", string: "default" };

// ── Helpers ────────────────────────────────────────────────────────────────────

const formatSchemaName = (s) =>
  s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const fieldsToRows = (fields = {}) =>
  Object.entries(fields).map(([name, spec]) => ({ name, ...spec }));

const rowsToFields = (rows = []) => {
  const out = {};
  rows.forEach(({ name, type, required, aliases, regex, pattern }) => {
    if (!name) return;
    const spec = { type: type || "string", required: !!required };
    if (aliases?.length) spec.aliases = aliases;
    if (regex) spec.regex = regex;
    if (pattern) spec.pattern = pattern;
    out[name] = spec;
  });
  return out;
};

// ── FieldEditorModal ───────────────────────────────────────────────────────────

function FieldEditorModal({ open, initial, onOk, onCancel }) {
  const [form] = Form.useForm();

  useEffect(() => {
    if (open) form.setFieldsValue(initial || EMPTY_FIELD);
  }, [open, initial, form]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      onOk(values);
    } catch (_) {}
  };

  return (
    <Modal
      title={
        <Space>
          {initial?.name ? <EditOutlined /> : <PlusOutlined />}
          {initial?.name ? `Edit: ${initial.name}` : "Add Field"}
        </Space>
      }
      open={open}
      onOk={handleOk}
      onCancel={onCancel}
      okText="Save Field"
      width={560}
      destroyOnClose
      okButtonProps={{ icon: <SaveOutlined /> }}
    >
      <Form form={form} layout="vertical" initialValues={EMPTY_FIELD} style={{ paddingTop: 8 }}>
        <Row gutter={12}>
          <Col span={14}>
            <Form.Item
              label="Field name"
              name="name"
              rules={[
                { required: true, message: "Required" },
                { pattern: /^[a-z][a-z0-9_]*$/, message: "Lowercase, digits, underscores only" },
              ]}
              tooltip="Snake_case identifier, e.g. invoice_number"
            >
              <Input placeholder="e.g. invoice_number" disabled={!!initial?.name} />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item label="Type" name="type" rules={[{ required: true }]}>
              <Select options={FIELD_TYPES} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="required" valuePropName="checked">
          <Checkbox>
            <Text strong>Required field</Text>{" "}
            <Text type="secondary" style={{ fontSize: 12 }}>
              — validation fails if missing
            </Text>
          </Checkbox>
        </Form.Item>
        <Form.Item
          label="Aliases"
          name="aliases"
          tooltip="Labels the extractor looks for in OCR text, e.g. 'Invoice No', 'Inv #'"
        >
          <Select
            mode="tags"
            placeholder="Type an alias and press Enter"
            tokenSeparators={[","]}
            style={{ width: "100%" }}
          />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              label="Extraction regex"
              name="regex"
              tooltip="If set, overrides alias matching; first capture group is used"
            >
              <Input placeholder="e.g. [A-Z]{2,4}-?\d{3,}" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label="Validation pattern"
              name="pattern"
              tooltip="Full-match regex checked during validation"
            >
              <Input placeholder="e.g. \d{4}-\d{2}-\d{2}" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}

// ── SchemaEditor ───────────────────────────────────────────────────────────────

function SchemaEditor({ schema, onSave, onDelete, saving, isMobile }) {
  const [docType, setDocType] = useState(schema?.document_type || "");
  const [hints, setHints] = useState(schema?.classifier_hints || []);
  const [rows, setRows] = useState(fieldsToRows(schema?.fields));
  const [fieldModal, setFieldModal] = useState({ open: false, row: null });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scrollY, setScrollY] = useState(300);
  const tableWrapRef = useRef(null);
  const isNew = !schema?.document_type;
  const isDirty = useRef(false);

  // Notify parent that editor is mounted (clears skeleton)
  useEffect(() => {
    // no-op: switching is now cleared by timeout in parent
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep tbody height fixed so pagination always shows at bottom
  // Use dynamic measurement so actual pagination margin/size is accounted for
  useEffect(() => {
    const el = tableWrapRef.current;
    if (!el) return;
    const compute = () => {
      const h = el.getBoundingClientRect().height;
      const thead = el.querySelector('.ant-table-thead');
      const pag   = el.querySelector('.ant-table-pagination');
      const theadH = thead ? thead.getBoundingClientRect().height : 39;
      let pagH = 0;
      if (pag) {
        const r = pag.getBoundingClientRect();
        if (r.height > 0) {
          const s = window.getComputedStyle(pag);
          pagH = r.height
            + parseFloat(s.marginTop  || '0')
            + parseFloat(s.marginBottom || '0');
        }
      }
      setScrollY(Math.max(60, h - theadH - pagH - 4));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    // Re-compute when pagination appears/disappears (row count crosses pageSize)
    const mo = new MutationObserver(compute);
    mo.observe(el, { childList: true, subtree: false });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, []);

  useEffect(() => {
    setDocType(schema?.document_type || "");
    setHints(schema?.classifier_hints || []);
    setRows(fieldsToRows(schema?.fields));
    isDirty.current = false;
  }, [schema]);

  const markDirty = () => { isDirty.current = true; };

  const handleSaveSchema = () => {
    if (!docType.trim()) { message.error("Document type name is required"); return; }
    if (!/^[a-z0-9_-]{1,64}$/.test(docType)) {
      message.error("Must be lowercase alphanumeric/underscore/hyphen, max 64 chars");
      return;
    }
    onSave(docType, {
      document_type: docType,
      ...(hints.length ? { classifier_hints: hints } : {}),
      fields: rowsToFields(rows),
    });
  };

  const handleFieldSave = (values) => {
    if (fieldModal.row) {
      setRows((prev) =>
        prev.map((r) => (r.name === fieldModal.row.name ? { ...r, ...values } : r))
      );
    } else {
      if (rows.some((r) => r.name === values.name)) {
        message.error(`Field '${values.name}' already exists`);
        return;
      }
      setRows((prev) => [...prev, values]);
    }
    markDirty();
    setFieldModal({ open: false, row: null });
  };

  const requiredCount = rows.filter((r) => r.required).length;
  const fieldCount = rows.length;

  const columns = [
    {
      title: "Field",
      dataIndex: "name",
      width: 170,
      render: (v, row) => (
        <Space size={4}>
          <Text code style={{ fontSize: 12 }}>{v}</Text>
          {row.required && (
            <Tooltip title="Required">
              <span style={{ color: "#ff4d4f", fontSize: 12, fontWeight: 700 }}>*</span>
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: "Type",
      dataIndex: "type",
      width: 80,
      render: (v) => (
        <Tag color={TYPE_COLOR[v] || "default"} style={{ fontSize: 11 }}>{v}</Tag>
      ),
    },
    {
      title: "Aliases",
      dataIndex: "aliases",
      ellipsis: true,
      render: (aliases = []) => (
        <Space wrap size={3}>
          {aliases.slice(0, 2).map((a) => (
            <Tag key={a} style={{ fontSize: 11, margin: 0 }}>{a}</Tag>
          ))}
          {aliases.length > 2 && (
            <Tooltip title={aliases.slice(2).join(", ")}>
              <Tag style={{ fontSize: 11, margin: 0, cursor: "pointer" }}>+{aliases.length - 2}</Tag>
            </Tooltip>
          )}
          {!aliases.length && <Text type="secondary" style={{ fontSize: 11 }}>&mdash;</Text>}
        </Space>
      ),
    },
    {
      title: "Regex",
      dataIndex: "regex",
      width: 120,
      render: (v) =>
        v ? (
          <Tooltip title={v}>
            <Text code style={{ fontSize: 11 }}>
              {v.length > 14 ? v.slice(0, 14) + "…" : v}
            </Text>
          </Tooltip>
        ) : (
          <Text type="secondary" style={{ fontSize: 11 }}>&mdash;</Text>
        ),
    },
    {
      title: "",
      width: 72,
      align: "center",
      render: (_, row) => (
        <Space size={4}>
          <Tooltip title="Edit field">
            <Button
              size="small"
              type="text"
              icon={<EditOutlined />}
              onClick={() => setFieldModal({ open: true, row })}
            />
          </Tooltip>
          <Popconfirm
            title={`Remove '${row.name}'?`}
            onConfirm={() => { setRows((prev) => prev.filter((r) => r.name !== row.name)); markDirty(); }}
          >
            <Button size="small" type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const mobileColumns = [columns[0], columns[1], columns[4]];

  return (
    <div className="schema-editor">

      {/* ── Compact top bar ─────────────────────────────────────────────── */}
      <div className="schema-editor-topbar">
        <div className="schema-editor-title">
          <FileTextOutlined style={{ color: "#1677ff", fontSize: 16 }} />
          <Text strong style={{ fontSize: 15 }}>
            {isNew ? "New Schema" : formatSchemaName(schema.document_type)}
          </Text>
          {!isNew && (
            <div className="schema-topbar-meta">
              <Tag color="blue" style={{ margin: 0 }}>
                {fieldCount} field{fieldCount !== 1 ? "s" : ""}
              </Tag>
              {requiredCount > 0 && (
                <Tag color="red" style={{ margin: 0 }}>{requiredCount} required</Tag>
              )}
              <Tooltip title="Classifier keywords used for auto-detection">
                <Tag
                  icon={<KeyOutlined />}
                  color={hints.length ? "geekblue" : "default"}
                  style={{ margin: 0, cursor: "pointer" }}
                  onClick={() => setSettingsOpen(true)}
                >
                  {hints.length} keyword{hints.length !== 1 ? "s" : ""}
                </Tag>
              </Tooltip>
            </div>
          )}
        </div>

        <Space size={6}>
          <Tooltip title="Edit schema ID and classifier keywords">
            <Button
              size="small"
              icon={<SettingOutlined />}
              onClick={() => setSettingsOpen(true)}
            >
              Settings
            </Button>
          </Tooltip>
          {!isNew && (
            <Popconfirm
              title={`Delete '${schema.document_type}'?`}
              description="This schema file will be permanently removed."
              onConfirm={() => onDelete(schema.document_type)}
              okText="Delete"
              okButtonProps={{ danger: true }}
            >
              <Button danger size="small" icon={<DeleteOutlined />}>Delete</Button>
            </Popconfirm>
          )}
          <Button
            type="primary"
            size="small"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={handleSaveSchema}
          >
            Save
          </Button>
        </Space>
      </div>

      {/* ── Fields header + table (fills all remaining height) ──────────── */}
      <div className="schema-fields-header">
        <Space size={8}>
          <Text strong style={{ fontSize: 13 }}>Fields</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>({fieldCount})</Text>
          {requiredCount > 0 && (
            <Text type="secondary" style={{ fontSize: 11 }}>&middot; {requiredCount} required</Text>
          )}
        </Space>
        <Button
          type="dashed"
          size="small"
          icon={<PlusOutlined />}
          onClick={() => setFieldModal({ open: true, row: null })}
        >
          Add Field
        </Button>
      </div>

      <div className="schema-editor-table-wrap" ref={tableWrapRef}>
        <Table
          dataSource={rows}
          rowKey="name"
          columns={isMobile ? mobileColumns : columns}
          size="small"
          pagination={{ pageSize: 10, hideOnSinglePage: true, size: "small", showSizeChanger: false }}
          scroll={isMobile ? { y: 260, x: "max-content" } : { y: scrollY }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No fields yet — click Add Field to get started"
                style={{ margin: "32px 0" }}
              />
            ),
          }}
        />
      </div>

      {/* ── Schema Settings Modal ────────────────────────────────────────── */}
      <Modal
        title={
          <Space size={8}>
            <SettingOutlined style={{ color: "#1677ff" }} />
            <span>Schema Settings</span>
          </Space>
        }
        open={settingsOpen}
        onCancel={() => setSettingsOpen(false)}
        footer={[
          <Button key="close" onClick={() => setSettingsOpen(false)}>Close</Button>,
        ]}
        width={520}
        destroyOnHide
      >
        <div className="schema-settings-modal-body">
          <div className="schema-section-label">Document Type ID</div>
          <Input
            value={docType}
            onChange={(e) => { setDocType(e.target.value.toLowerCase().replace(/\s/g, "_")); markDirty(); }}
            placeholder="e.g. purchase_order"
            disabled={!isNew}
            size="small"
            style={{ marginBottom: 4 }}
          />
          <div className="schema-hint" style={{ marginBottom: 20 }}>
            Lowercase, underscores / hyphens, max 64 chars
          </div>

          <div className="schema-section-label">
            Classifier Keywords{" "}
            <Text type="secondary" style={{ fontSize: 11, fontWeight: 400 }}>(auto-detection hints)</Text>
          </div>
          <Select
            mode="tags"
            value={hints}
            onChange={(v) => { setHints(v); markDirty(); }}
            placeholder="Type a keyword and press Enter"
            tokenSeparators={[","]}
            style={{ width: "100%" }}
          />
          <div className="schema-hint">
            Phrases that signal this document type in OCR text
          </div>
        </div>
      </Modal>

      <FieldEditorModal
        open={fieldModal.open}
        initial={fieldModal.row}
        onOk={handleFieldSave}
        onCancel={() => setFieldModal({ open: false, row: null })}
      />
    </div>
  );
}

// ── TestPanel ──────────────────────────────────────────────────────────────────

function TestPanel({ schemaType, panelOpen, onToggle, isMobile }) {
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
          <Space size={8} style={{ flex: 1, minWidth: 0 }}>
            <ExperimentOutlined style={{ color: panelOpen ? "#1677ff" : "#8c8c8c", flexShrink: 0 }} />
            {panelOpen && <Text strong style={{ fontSize: 13 }}>Test Extraction</Text>}
            {panelOpen && schemaType && (
              <Tag color="blue" style={{ fontSize: 11, margin: 0, flexShrink: 0 }}>
                {formatSchemaName(schemaType)}
              </Tag>
            )}
          </Space>
          <Button
            type="text"
            size="small"
            icon={panelOpen ? <RightOutlined style={{ fontSize: 10 }} /> : <LeftOutlined style={{ fontSize: 10 }} />}
            onClick={(e) => { e.stopPropagation(); onToggle(); }}
            style={{ flexShrink: 0 }}
          />
        </div>
      )}

      {(panelOpen || isMobile) && <div className="test-panel-body">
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
            style={{ width: "100%" }}
            size="small"
            loading={docsLoading}
            filterOption={(input, opt) =>
              opt.label.toLowerCase().includes(input.toLowerCase())
            }
            notFoundContent={
              <Text type="secondary" style={{ fontSize: 12 }}>No completed documents</Text>
            }
          />
          <Button
            type="primary"
            size="small"
            icon={<ExperimentOutlined />}
            loading={running}
            onClick={handleRun}
            disabled={!selectedDoc}
            style={{ marginTop: 8, width: "100%" }}
          >
            Run Extraction
          </Button>
        </div>

        {error && (
          <Alert type="error" message={error} showIcon style={{ fontSize: 12 }} />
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
                style={{ backgroundColor: extracted > 0 ? "#1677ff" : "#bbb", fontSize: 11 }}
              />
            </div>
            <div className="test-result-doctype">
              <Text type="secondary" style={{ fontSize: 11 }}>Detected: </Text>
              <Text code style={{ fontSize: 11 }}>{result.document_type}</Text>
            </div>

            {result.errors?.length > 0 && (
              <Alert
                type="warning"
                style={{ fontSize: 12 }}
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
                label: <Text code style={{ fontSize: 11 }}>{k}</Text>,
                children:
                  v !== null && v !== undefined ? (
                    <Text style={{ fontSize: 12 }}>{String(v)}</Text>
                  ) : (
                    <Text type="secondary" style={{ fontSize: 12 }}>&mdash;</Text>
                  ),
              }))}
            />
          </div>
        )}

        {!result && !error && !running && (
          <div className="test-empty">
            <ExperimentOutlined style={{ fontSize: 28, color: "#d9d9d9" }} />
            <Text type="secondary" style={{ fontSize: 12, textAlign: "center" }}>
              Select a completed document and click Run Extraction
            </Text>
          </div>
        )}
      </div>}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function SchemaBuilderPage() {
  const [schemas, setSchemas] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(null);
  const [switching, setSwitching] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [testPanelOpen, setTestPanelOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [testDrawerOpen, setTestDrawerOpen] = useState(false);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  const fetchSchemas = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getSchemas();
      setSchemas(data);
      // Auto-select first schema on initial load
      setSelected((prev) => {
        if (prev === null) {
          const keys = Object.keys(data).sort();
          return keys.length > 0 ? keys[0] : null;
        }
        return prev;
      });
    } catch (e) {
      message.error("Failed to load schemas: " + e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // On mount: trigger a server-side reload so any schema files added
  // while the server was running are picked up immediately.
  useEffect(() => {
    reloadSchemas().catch(() => {}).then(() => fetchSchemas());
  }, [fetchSchemas]);

  // Clear skeleton after selection — data is already in memory, just visual feedback
  useEffect(() => {
    if (!switching) return;
    const t = setTimeout(() => setSwitching(false), 180);
    return () => clearTimeout(t);
  }, [switching]);

  const handleRefresh = async () => {
    setLoading(true);
    try { await reloadSchemas(); } catch (_) {}
    await fetchSchemas();
  };

  const handleSave = async (docType, schema) => {
    setSaving(true);
    try {
      await saveSchema(docType, schema);
      message.success(`Schema '${docType}' saved`);
      await fetchSchemas();
      setSelected(docType);
    } catch (e) {
      message.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (docType) => {
    try {
      await deleteSchema(docType);
      message.success(`Schema '${docType}' deleted`);
      setSelected(null);
      await fetchSchemas();
    } catch (e) {
      message.error(e.message);
    }
  };

  const allTypes = Object.keys(schemas).sort();
  const filteredTypes = sidebarSearch
    ? allTypes.filter(
        (t) =>
          t.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
          formatSchemaName(t).toLowerCase().includes(sidebarSearch.toLowerCase())
      )
    : allTypes;

  // ── Mobile layout (navigation pattern: list ↔ editor) ──────────────────────
  if (isMobile) {
    return (
      <div className="schema-builder-page">
        <div className="schema-builder-page-header">
          <div className="sb-mobile-header-left">
            <ApartmentOutlined style={{ fontSize: 18, color: "#1677ff", flexShrink: 0 }} />
            <Text strong style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Schema Builder</Text>
            {!loading && allTypes.length > 0 && (
              <Tag color="blue" style={{ flexShrink: 0 }}>{allTypes.length}</Tag>
            )}
          </div>
          <div className="sb-mobile-header-right">
            <Button icon={<ReloadOutlined />} size="small" onClick={handleRefresh} loading={loading}>
              Refresh
            </Button>
            <Button type="primary" icon={<PlusOutlined />} size="small" onClick={() => setSelected("__new__")}>
              New
            </Button>
          </div>
        </div>

        {selected === null ? (
          /* ── Schema list ─────────────────────────────────────────────── */
          <div className="sb-mobile-list-wrap">
            <div className="sb-mobile-search">
              <Input
                prefix={<SearchOutlined style={{ color: "#bbb", fontSize: 12 }} />}
                placeholder="Search schemas\u2026"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                allowClear
              />
            </div>
            {loading ? (
              <div className="sb-mobile-skeleton">
                <Skeleton active paragraph={{ rows: 5 }} />
              </div>
            ) : filteredTypes.length === 0 ? (
              <div className="sb-mobile-empty">
                {allTypes.length === 0 ? (
                  <>
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No schemas yet" />
                    <Button
                      type="primary"
                      ghost
                      icon={<PlusOutlined />}
                      onClick={() => setSelected("__new__")}
                      style={{ marginTop: 16 }}
                    >
                      Create first schema
                    </Button>
                  </>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No matches" />
                )}
              </div>
            ) : (
              <div className="sb-mobile-list">
                {filteredTypes.map((t) => {
                  const fc = Object.keys(schemas[t]?.fields || {}).length;
                  const reqCount = Object.values(schemas[t]?.fields || {}).filter((f) => f.required).length;
                  return (
                    <div
                      key={t}
                      className="sb-mobile-list-item"
                      onClick={() => { setSwitching(true); setSelected(t); }}
                    >
                      <div className="sb-mobile-item-icon">
                        <FileTextOutlined style={{ fontSize: 16, color: "#1677ff" }} />
                      </div>
                      <div className="sb-mobile-item-body">
                        <Text strong style={{ fontSize: 14, display: "block" }}>{formatSchemaName(t)}</Text>
                        <div className="sb-mobile-item-meta">
                          <Tag color="blue" style={{ fontSize: 11, margin: 0 }}>
                            {fc} field{fc !== 1 ? "s" : ""}
                          </Tag>
                          {reqCount > 0 && (
                            <Tag color="red" style={{ fontSize: 11, margin: 0 }}>{reqCount} req</Tag>
                          )}
                        </div>
                      </div>
                      <RightOutlined style={{ fontSize: 11, color: "#bbb" }} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ── Schema editor ───────────────────────────────────────────── */
          <div className="sb-mobile-editor-wrap">
            <div className="sb-mobile-back-bar">
              <Button
                type="text"
                size="small"
                icon={<LeftOutlined />}
                className="sb-mobile-back-btn"
                onClick={() => { setSelected(null); setSwitching(false); }}
              >
                All Schemas
              </Button>
              {selected !== "__new__" && (
                <Button
                  size="small"
                  icon={<ExperimentOutlined />}
                  onClick={() => setTestDrawerOpen(true)}
                >
                  Test
                </Button>
              )}
            </div>
            {(switching || (loading && selected !== "__new__")) ? (
              <div className="sb-mobile-skeleton">
                <Skeleton active paragraph={{ rows: 8 }} />
              </div>
            ) : (
              <SchemaEditor
                key={selected}
                schema={selected === "__new__" ? null : schemas[selected]}
                onSave={handleSave}
                onDelete={handleDelete}
                saving={saving}
                isMobile
              />
            )}
          </div>
        )}

        {/* Test Extraction — bottom Drawer */}
        {selected && selected !== "__new__" && (
          <Drawer
            title={
              <Space>
                <ExperimentOutlined style={{ color: "#1677ff" }} />
                <span>Test Extraction</span>
                <Tag color="blue" style={{ fontSize: 11 }}>{formatSchemaName(selected)}</Tag>
              </Space>
            }
            placement="bottom"
            height="75vh"
            open={testDrawerOpen}
            onClose={() => setTestDrawerOpen(false)}
            styles={{ body: { padding: 0 } }}
          >
            <TestPanel
              schemaType={selected}
              panelOpen
              onToggle={() => setTestDrawerOpen(false)}
              isMobile
            />
          </Drawer>
        )}
      </div>
    );
  }

  // ── Desktop layout ───────────────────────────────────────────────────────────
  return (
    <div className="schema-builder-page">
      {/* Page header */}
      <div className="schema-builder-page-header">
        <Space align="center" size={10}>
          <ApartmentOutlined style={{ fontSize: 22, color: "#1677ff" }} />
          <Title level={4} style={{ margin: 0 }}>Schema Builder</Title>
          {!loading && (
            <Tag color="blue">{allTypes.length} schema{allTypes.length !== 1 ? "s" : ""}</Tag>
          )}
        </Space>
        <Space>
          <Tooltip title="Reload all schemas from disk">
            <Button
              icon={<ReloadOutlined />}
              size="small"
              onClick={handleRefresh}
              loading={loading}
            >
              Refresh
            </Button>
          </Tooltip>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            size="small"
            onClick={() => setSelected("__new__")}
          >
            New Schema
          </Button>
        </Space>
      </div>

      <div className="schema-builder-layout">
        {/* Left sidebar */}
        <div className={`schema-sidebar${sidebarCollapsed ? " collapsed" : ""}`}>
          {/* Collapse toggle header */}
          <div className="schema-sidebar-header">
            <Tooltip
              title={sidebarCollapsed ? "Expand schema list" : "Collapse schema list"}
              placement="right"
            >
              <Button
                type="text"
                size="small"
                icon={sidebarCollapsed ? <RightOutlined /> : <LeftOutlined />}
                onClick={() => setSidebarCollapsed((c) => !c)}
                className="schema-sidebar-toggle-btn"
              />
            </Tooltip>
            {!sidebarCollapsed && (
              <Text
                type="secondary"
                style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", userSelect: "none" }}
              >
                Schemas
              </Text>
            )}
          </div>

          {!sidebarCollapsed && (
            <>
              <div className="schema-sidebar-search">
                <Input
                  prefix={<SearchOutlined style={{ color: "#bbb", fontSize: 12 }} />}
                  placeholder="Search schemas\u2026"
                  size="small"
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  allowClear
                />
              </div>

              {loading ? (
                <div className="schema-sidebar-loading">
                  <Spin size="small" />
                  <Text type="secondary" style={{ fontSize: 12, marginTop: 8 }}>Loading\u2026</Text>
                </div>
              ) : filteredTypes.length === 0 ? (
                <div className="schema-sidebar-empty">
                  {allTypes.length === 0 ? (
                    <>
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={
                          <Text type="secondary" style={{ fontSize: 12 }}>No schemas yet</Text>
                        }
                      />
                      <Button
                        type="dashed"
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() => setSelected("__new__")}
                        style={{ marginTop: 8 }}
                      >
                        Create first
                      </Button>
                    </>
                  ) : (
                    <Text type="secondary" style={{ fontSize: 12 }}>No matches</Text>
                  )}
                </div>
              ) : (
                <div className="schema-sidebar-list">
                  {filteredTypes.map((t) => {
                    const fc = Object.keys(schemas[t]?.fields || {}).length;
                    const isActive = selected === t;
                    return (
                      <div
                        key={t}
                        className={`schema-sidebar-item${isActive ? " active" : ""}`}
                        onClick={() => {
                          if (!isActive) {
                            setSwitching(true);
                            setSelected(t);
                          }
                        }}
                        title={t}
                      >
                        <div className="schema-sidebar-item-name">
                          <FileTextOutlined
                            style={{
                              fontSize: 13,
                              color: isActive ? "#1677ff" : "#8c8c8c",
                              flexShrink: 0,
                              marginRight: 8,
                            }}
                          />
                          <span className="schema-sidebar-label">
                            {formatSchemaName(t)}
                          </span>
                        </div>
                        <span className="schema-sidebar-count">{fc}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right content */}
        <div className="schema-main">
          {loading && selected === null ? (
            <div className="schema-editor-skeleton">
              <Skeleton active paragraph={{ rows: 1 }} style={{ marginBottom: 12 }} />
              <Skeleton active paragraph={{ rows: 8 }} />
            </div>
          ) : selected == null ? (
            <div className="schema-main-empty">
              <ApartmentOutlined style={{ fontSize: 52, color: "#e8e8e8" }} />
              <Text type="secondary" style={{ fontSize: 14 }}>
                Select a schema from the list, or create a new one
              </Text>
              <Button
                type="primary"
                ghost
                icon={<PlusOutlined />}
                onClick={() => setSelected("__new__")}
              >
                New Schema
              </Button>
            </div>
          ) : (
            <div className="schema-main-panels">
              <div className="schema-editor-panel">
                {(switching || (loading && selected !== "__new__")) ? (
                  <div className="schema-editor-skeleton">
                    <Skeleton active paragraph={{ rows: 1 }} style={{ marginBottom: 12 }} />
                    <Skeleton active paragraph={{ rows: 8 }} />
                  </div>
                ) : (
                  <SchemaEditor
                    key={selected}
                    schema={selected === "__new__" ? null : schemas[selected]}
                    onSave={handleSave}
                    onDelete={handleDelete}
                    saving={saving}
                  />
                )}
              </div>
              {selected !== "__new__" && (
                <div className={`schema-test-panel${testPanelOpen ? "" : " collapsed"}`}>
                  <TestPanel
                    schemaType={selected}
                    panelOpen={testPanelOpen}
                    onToggle={() => setTestPanelOpen((o) => !o)}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
