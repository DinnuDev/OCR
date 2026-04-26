import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Collapse,
  Drawer,
  Form,
  Input,
  InputNumber,
  message,
  Popconfirm,
  Radio,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  BulbOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  CodeOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleFilled,
  LoadingOutlined,
  MinusCircleOutlined,
  PlusOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  ThunderboltFilled,
  ThunderboltOutlined,
  WarningFilled,
  SisternodeOutlined,
} from "@ant-design/icons";

import {
  createRule,
  deleteRule,
  getRules,
  getSchemas,
  saveSchema,
  testRules,
  toggleRule,
  updateRule,
} from "../services/documentService";
import "./RuleBuilder.css";

const { Text, Title } = Typography;

// â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const OPERATORS = [
  { label: "equals (==)",    value: "==" },
  { label: "not equals (!=)", value: "!=" },
  { label: "greater than (>)",   value: ">" },
  { label: "greater or eq (>=)", value: ">=" },
  { label: "less than (<)",      value: "<" },
  { label: "less or eq (<=)",    value: "<=" },
  { label: "in list",      value: "in" },
  { label: "not in list",  value: "not_in" },
  { label: "contains",     value: "contains" },
  { label: "starts with",  value: "starts_with" },
  { label: "ends with",    value: "ends_with" },
];

const DECISIONS = [
  { label: "Approve",       value: "approve",       color: "#389e0d" },
  { label: "Reject",        value: "reject",        color: "#cf1322" },
  { label: "Flag",          value: "flag",          color: "#ad6800" },
  { label: "Manual Review", value: "manual_review", color: "#d46b08" },
  { label: "Pass",          value: "pass",          color: "#389e0d" },
];

const CONFLICT_STRATEGIES = [
  { label: "Priority-based",  value: "PRIORITY_BASED",    description: "Lowest priority number wins" },
  { label: "Action-weighted", value: "ACTION_WEIGHTED",   description: "Highest-severity action wins" },
  { label: "Most specific",   value: "MOST_SPECIFIC_RULE",description: "Most conditions evaluated wins" },
  { label: "Combine all",     value: "COMBINE_ACTIONS",   description: "Collect all matched actions" },
];

const EVAL_MODES = [
  { label: "First match only", value: "FIRST_MATCH" },
  { label: "Evaluate all",     value: "ALL_MATCH" },
];

// 1003 demo data
const DEMO_SCHEMA_1003 = {
  fields: {
    borrower_name:     { type: "string", required: true,  aliases: ["applicant", "borrower"] },
    loan_amount:       { type: "number", required: true,  aliases: ["loan amount", "principal"] },
    annual_income:     { type: "number", required: true,  aliases: ["income", "gross income"] },
    credit_score:      { type: "number", required: true,  aliases: ["fico", "credit"] },
    dti_ratio:         { type: "number", required: true,  aliases: ["debt-to-income", "dti"] },
    ltv_ratio:         { type: "number", required: true,  aliases: ["loan-to-value", "ltv"] },
    employment_status: { type: "string", required: true,  aliases: ["employment", "job status"] },
    loan_type:         { type: "string", required: false, aliases: ["loan program"] },
    property_type:     { type: "string", required: false, aliases: ["property"] },
    property_address:  { type: "string", required: false, aliases: ["address"] },
  },
  classifier_hints: ["1003", "uniform residential loan", "fannie mae", "freddie mac"],
};

const DEMO_RULES_1003 = [
  {
    name: "Reject â€” Credit Score Below 580",
    priority: 5,
    actions: { decision: "reject" },
    conditions: { all: [{ field: "credit_score", operator: "<", value: "580" }] },
  },
  {
    name: "Reject â€” Unemployed Applicant",
    priority: 6,
    actions: { decision: "reject" },
    conditions: { all: [{ field: "employment_status", operator: "==", value: "unemployed" }] },
  },
  {
    name: "Manual Review â€” Fair Credit High DTI",
    priority: 20,
    actions: { decision: "manual_review" },
    conditions: {
      all: [
        { field: "credit_score", operator: "<",  value: "660" },
        { field: "dti_ratio",    operator: ">",  value: "0.43" },
      ],
    },
  },
  {
    name: "Flag â€” High LTV Conventional Loan",
    priority: 30,
    actions: { decision: "flag" },
    conditions: {
      all: [
        { field: "ltv_ratio",  operator: ">",  value: "0.80" },
        { field: "loan_type",  operator: "==", value: "conventional" },
      ],
    },
  },
  {
    name: "Manual Review â€” Jumbo Loan Low Credit",
    priority: 40,
    actions: { decision: "manual_review" },
    conditions: {
      all: [
        { field: "loan_amount",  operator: ">",  value: "726200" },
        { field: "credit_score", operator: "<",  value: "700" },
      ],
    },
  },
  {
    name: "Approve â€” Strong Application",
    priority: 100,
    actions: { decision: "approve" },
    conditions: {
      all: [
        { field: "credit_score", operator: ">=", value: "700" },
        { field: "dti_ratio",    operator: "<=", value: "0.36" },
      ],
    },
  },
];

// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function decisionKey(decision) {
  if (!decision) return "default";
  const d = String(decision).toLowerCase();
  if (d === "reject")                  return "reject";
  if (d === "manual_review")           return "manual_review";
  if (d === "flag")                    return "flag";
  if (d === "approve" || d === "pass") return "approve";
  return "default";
}

function accentColor(decision) {
  const map = {
    reject: "#ff4d4f", manual_review: "#fa8c16",
    flag: "#faad14", approve: "#52c41a", default: "#2f54eb",
  };
  return map[decisionKey(decision)] || map.default;
}

function countConditions(cond) {
  if (!cond) return 0;
  const mode = "all" in cond ? "all" : "any";
  return (cond[mode] || []).reduce((acc, c) => {
    if ("all" in c || "any" in c) return acc + countConditions(c);
    return acc + 1;
  }, 0);
}

function DecisionBadge({ decision }) {
  const key = decisionKey(decision);
  const label = decision ? String(decision).replace("_", " ") : "none";
  const icons = {
    approve: <CheckCircleFilled />, pass: <CheckCircleFilled />,
    reject:  <CloseCircleFilled />, flag: <WarningFilled />,
    manual_review: <ExclamationCircleFilled />, default: null,
  };
  return (
    <span className={`rb-decision-badge ${key}`}>
      {icons[key]}
      {label}
    </span>
  );
}

// â”€â”€ Condition Tree â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function LeafRow({ cond, path, onChange, onRemove, fields }) {
  const update = (k, v) => onChange(path, { ...cond, [k]: v });
  return (
    <div className="rb-leaf">
      <div className="rb-leaf-field">
        <Select size="small" style={{ width: "100%" }} placeholder="Field"
          value={cond.field || undefined} onChange={(v) => update("field", v)}
          showSearch options={fields.map((f) => ({ label: f, value: f }))}
          allowClear popupMatchSelectWidth={false} />
      </div>
      <div className="rb-leaf-op">
        <Select size="small" style={{ width: "100%" }} placeholder="Operator"
          value={cond.operator || undefined} onChange={(v) => update("operator", v)}
          options={OPERATORS} popupMatchSelectWidth={false} />
      </div>
      <div className="rb-leaf-value">
        <Input size="small" style={{ width: "100%" }} placeholder="Value"
          value={cond.value ?? ""} onChange={(e) => update("value", e.target.value)} />
      </div>
      <Tooltip title="Remove condition">
        <Button size="small" type="text" danger icon={<MinusCircleOutlined />}
          onClick={() => onRemove(path)} style={{ flexShrink: 0 }} />
      </Tooltip>
    </div>
  );
}

function ConditionGroup({ cond, path, onChange, onRemove, fields, depth = 0 }) {
  const mode = "all" in cond ? "all" : "any";
  const children = cond[mode] || [];

  const switchMode = (newMode) => {
    const { [mode]: kids, ...rest } = cond;
    onChange(path, { ...rest, [newMode]: kids });
  };
  const addLeaf  = () => onChange(path, { [mode]: [...children, { field: "", operator: "==", value: "" }] });
  const addGroup = () => onChange(path, { [mode]: [...children, { all: [{ field: "", operator: "==", value: "" }] }] });
  const removeChild = (cp) => {
    const idx = parseInt(cp[cp.length - 1]);
    onChange(path, { [mode]: children.filter((_, i) => i !== idx) });
  };
  const changeChild = (cp, updated) => {
    const idx = parseInt(cp[cp.length - 1]);
    const next = [...children];
    next[idx] = updated;
    onChange(path, { [mode]: next });
  };

  const inner = (
    <div className="rb-cond-group">
      <div className="rb-cond-group-header">
        <span className="rb-cond-group-header-label">Match</span>
        <Radio.Group className="rb-mode-toggle" size="small" value={mode}
          onChange={(e) => switchMode(e.target.value)} optionType="button" buttonStyle="solid">
          <Radio.Button value="all">ALL</Radio.Button>
          <Radio.Button value="any">ANY</Radio.Button>
        </Radio.Group>
        <span style={{ flex: 1, fontSize: 11, color: "var(--text-secondary, #aaa)" }}>
          {mode === "all" ? "all conditions must be true" : "at least one must be true"}
        </span>
        {depth > 0 && (
          <Tooltip title="Remove group">
            <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => onRemove(path)} />
          </Tooltip>
        )}
      </div>
      <div className="rb-cond-group-children">
        {children.map((child, i) => {
          const cp = [...path, String(i)];
          if ("all" in child || "any" in child) {
            return <ConditionGroup key={i} cond={child} path={cp} onChange={changeChild} onRemove={removeChild} fields={fields} depth={depth + 1} />;
          }
          return <LeafRow key={i} cond={child} path={cp} onChange={changeChild} onRemove={removeChild} fields={fields} />;
        })}
        {children.length === 0 && (
          <div style={{ textAlign: "center", padding: "8px 0", color: "var(--text-secondary, #aaa)", fontSize: 12 }}>
            No conditions yet â€” add one below
          </div>
        )}
      </div>
      <div className="rb-cond-group-footer">
        <Button size="small" icon={<PlusOutlined />} onClick={addLeaf} style={{ fontSize: 12 }}>Add condition</Button>
        <Button size="small" icon={<SisternodeOutlined />} onClick={addGroup} style={{ fontSize: 12 }}>Add group</Button>
      </div>
    </div>
  );

  if (depth > 0) return <div className="rb-cond-group-nested">{inner}</div>;
  return inner;
}

// â”€â”€ Rule Editor (inside Drawer) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function RuleEditor({ rule, schemas, onSaved, onCancel }) {
  const [form] = Form.useForm();
  const [conditions, setConditions] = useState(
    rule?.conditions || { all: [{ field: "", operator: "==", value: "" }] },
  );
  const [saving, setSaving] = useState(false);

  const docType = Form.useWatch("document_type", form);
  const selectedDecision = Form.useWatch("decision", form);
  const fields = docType && schemas[docType] ? Object.keys(schemas[docType].fields || {}) : [];

  useEffect(() => {
    if (rule) {
      form.setFieldsValue({
        name: rule.name, document_type: rule.document_type,
        priority: rule.priority, is_active: rule.is_active,
        decision: rule.actions?.decision || "",
      });
      setConditions(rule.conditions || { all: [] });
    } else {
      form.resetFields();
      form.setFieldsValue({ priority: 100, is_active: true });
      setConditions({ all: [{ field: "", operator: "==", value: "" }] });
    }
  }, [rule?.id]);

  const save = async () => {
    try {
      const v = await form.validateFields();
      setSaving(true);
      const payload = {
        name: v.name.trim(), document_type: v.document_type,
        priority: v.priority ?? 100, is_active: v.is_active ?? true,
        conditions, actions: { decision: v.decision },
      };
      if (rule?.id) { await updateRule(rule.id, payload); message.success("Rule updated"); }
      else          { await createRule(payload);           message.success("Rule created"); }
      onSaved?.();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const condChange = useCallback((_path, updated) => setConditions(updated), []);

  return (
    <Form form={form} layout="vertical">
      {/* â”€â”€ Basics â”€â”€ */}
      <div className="rb-drawer-section">
        <div className="rb-drawer-section-title">Rule details</div>
        <Form.Item name="name" label="Rule name"
          rules={[{ required: true, message: "Enter a name" }]} style={{ marginBottom: 12 }}>
          <Input placeholder="e.g. Reject â€” Credit Score Below 580" />
        </Form.Item>
        <div className="rb-drawer-grid-3">
          <Form.Item name="document_type" label="Document type"
            rules={[{ required: true, message: "Required" }]} style={{ marginBottom: 0 }}>
            <Select placeholder="Select type"
              options={Object.keys(schemas).map((t) => ({ label: t, value: t }))} showSearch />
          </Form.Item>
          <Form.Item name="priority" label="Priority" style={{ marginBottom: 0 }}>
            <InputNumber min={0} max={9999} style={{ width: "100%" }} placeholder="100" />
          </Form.Item>
          <Form.Item name="is_active" label="Active" valuePropName="checked" style={{ marginBottom: 0 }}>
            <Switch />
          </Form.Item>
        </div>
      </div>

      {/* â”€â”€ Decision â”€â”€ */}
      <div className="rb-drawer-section">
        <div className="rb-drawer-section-title">Decision / outcome</div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Form.Item name="decision" rules={[{ required: true, message: "Select a decision" }]}
            style={{ marginBottom: 0, flex: "0 0 220px" }}>
            <Select placeholder="Select decision"
              options={DECISIONS.map((d) => ({
                value: d.value,
                label: (
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: d.color, display: "inline-block", flexShrink: 0 }} />
                    {d.label}
                  </span>
                ),
              }))} />
          </Form.Item>
          {selectedDecision && <DecisionBadge decision={selectedDecision} />}
        </div>
      </div>

      {/* â”€â”€ Conditions â”€â”€ */}
      <div className="rb-drawer-section">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div className="rb-drawer-section-title" style={{ marginBottom: 0 }}>Conditions</div>
          {fields.length === 0 && docType && (
            <span style={{ fontSize: 11, color: "#fa8c16" }}>No schema fields for "{docType}"</span>
          )}
        </div>
        <div className="rb-condition-tree">
          <ConditionGroup cond={conditions} path={[]} onChange={condChange}
            onRemove={() => {}} fields={fields} depth={0} />
        </div>
      </div>

      {/* â”€â”€ JSON preview â”€â”€ */}
      <div className="rb-drawer-section">
        <Collapse ghost size="small" items={[{
          key: "json",
          label: <span style={{ fontSize: 12, color: "var(--text-secondary, #888)" }}><CodeOutlined /> Condition JSON (preview)</span>,
          children: <pre className="rb-json-preview">{JSON.stringify(conditions, null, 2)}</pre>,
        }]} />
      </div>

      {/* â”€â”€ Footer â”€â”€ */}
      <div className="rb-drawer-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="primary" loading={saving} onClick={save}>
          {rule?.id ? "Save changes" : "Create rule"}
        </Button>
      </div>
    </Form>
  );
}

// â”€â”€ Test Rules Panel â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function TestPanel({ schemas }) {
  const [docType, setDocType]       = useState(null);
  const [fieldsJson, setFieldsJson] = useState("{}");
  const [mode, setMode]             = useState("FIRST_MATCH");
  const [strategy, setStrategy]     = useState("PRIORITY_BASED");
  const [loading, setLoading]       = useState(false);
  const [result, setResult]         = useState(null);
  const [error, setError]           = useState(null);

  const run = async () => {
    if (!docType) return message.warning("Select a document type first");
    let extracted;
    try { extracted = JSON.parse(fieldsJson); }
    catch { return message.error("Extracted fields must be valid JSON"); }
    setLoading(true); setError(null); setResult(null);
    try {
      const r = await testRules({ document_type: docType, extracted_fields: extracted, mode, conflict_strategy: strategy });
      setResult(r);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const handleDocTypeChange = (v) => {
    setDocType(v); setResult(null);
    if (schemas[v]) {
      const sample = Object.fromEntries(Object.keys(schemas[v].fields || {}).map((k) => [k, ""]));
      setFieldsJson(JSON.stringify(sample, null, 2));
    }
  };

  return (
    <div className="rb-test-panel">
      <div className="rb-test-config">
        <div>
          <div className="rb-field-label">Document type</div>
          <Select style={{ width: "100%" }} placeholder="Select type"
            options={Object.keys(schemas).map((t) => ({ label: t, value: t }))}
            onChange={handleDocTypeChange} showSearch value={docType} />
        </div>
        <div>
          <div className="rb-field-label">Evaluation mode</div>
          <Select style={{ width: "100%" }} value={mode} onChange={setMode} options={EVAL_MODES} />
        </div>
        <div>
          <div className="rb-field-label">Conflict strategy</div>
          <Select style={{ width: "100%" }} value={strategy} onChange={setStrategy}
            options={CONFLICT_STRATEGIES.map((s) => ({ label: s.label, value: s.value }))} />
        </div>
      </div>

      <div>
        <div className="rb-field-label">
          Extracted fields (JSON)
          {docType && <span style={{ marginLeft: 8, fontWeight: 400, color: "var(--text-secondary)" }}>â€” edit values to test different scenarios</span>}
        </div>
        <Input.TextArea rows={5} value={fieldsJson} onChange={(e) => setFieldsJson(e.target.value)}
          style={{ fontFamily: "'Fira Code', monospace", fontSize: 12 }}
          placeholder='{"credit_score": 720, "dti_ratio": 0.32}' />
      </div>

      <Button type="primary" icon={loading ? <LoadingOutlined /> : <PlayCircleOutlined />}
        loading={loading} onClick={run} disabled={!docType} size="large" style={{ alignSelf: "flex-start" }}>
        Run evaluation
      </Button>

      {error && <Alert type="error" showIcon message={error} />}

      {result && (
        <div className="rb-test-result">
          <div className="rb-test-result-header">
            <div>
              <div className="rb-test-decision-label">Decision</div>
              <div className="rb-test-decision-value"><DecisionBadge decision={result.decision ?? "none"} /></div>
            </div>
            {result.winning_rule && (
              <div style={{ marginLeft: 16 }}>
                <div className="rb-test-decision-label">Winning rule</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{result.winning_rule}</div>
              </div>
            )}
            <div style={{ marginLeft: "auto" }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary, #888)", background: "var(--surface-page, #f5f5f5)", padding: "3px 10px", borderRadius: 20, border: "1px solid var(--border-primary, #e8e8e8)" }}>
                {result.rules_evaluated} evaluated Â· {result.matched_rule_count} matched
              </span>
            </div>
          </div>
          {result.matched_rule_count > 0 && (
            <div className="rb-test-result-body">
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>Matched rules</div>
              {(result.matched_rules || []).filter((r) => r.matched).map((r) => (
                <div key={r.rule_id} className={`rb-matched-rule${r.rule_id === result.winning_rule ? " winner" : ""}`}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="rb-matched-rule-name">
                      {r.rule_id === result.winning_rule && <Tag color="success" style={{ marginRight: 6, fontSize: 10 }}>Winner</Tag>}
                      {r.rule_name || r.rule_id}
                    </div>
                    <div className="rb-trace-chips">
                      {(r.evaluation_trace || []).map((t, i) => (
                        <span key={i} className={`rb-trace-chip ${t.result ? "pass" : "fail"}`}>
                          {t.result ? <CheckCircleFilled /> : <CloseCircleFilled />}
                          {t.field} {t.operator} {String(t.expected)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <DecisionBadge decision={r.actions?.decision} />
                </div>
              ))}
              {result.conflict_resolution?.explanation?.length > 0 && (
                <Collapse ghost size="small" items={[{
                  key: "exp",
                  label: <span style={{ fontSize: 12 }}>Conflict resolution explanation</span>,
                  children: <pre style={{ fontSize: 11, margin: 0, color: "var(--text-secondary)" }}>{JSON.stringify(result.conflict_resolution.explanation, null, 2)}</pre>,
                }]} />
              )}
            </div>
          )}
          {result.matched_rule_count === 0 && (
            <div style={{ padding: "20px", textAlign: "center", color: "var(--text-secondary, #aaa)" }}>
              No rules matched for the provided field values.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// â”€â”€ Main Page â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export default function RuleBuilder() {
  const [rules, setRules]           = useState([]);
  const [schemas, setSchemas]       = useState({});
  const [loading, setLoading]       = useState(true);
  const [seeding, setSeeding]       = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [search, setSearch]         = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [activeTab, setActiveTab]   = useState("rules");

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rr, sr] = await Promise.all([getRules(), getSchemas()]);
      setRules(rr.rules || []);
      setSchemas(sr || {});
    } catch (e) {
      message.error(e.message || "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const seedDemo = async () => {
    setSeeding(true);
    try {
      await saveSchema("1003", DEMO_SCHEMA_1003);
      const existing = rules.filter((r) => r.document_type === "1003").map((r) => r.name);
      const toCreate = DEMO_RULES_1003.filter((r) => !existing.includes(r.name));
      await Promise.all(toCreate.map((r) => createRule({ ...r, document_type: "1003", is_active: true })));
      message.success(`1003 demo loaded â€” ${toCreate.length} rule(s) created`);
      await fetchAll();
    } catch (e) {
      message.error(e.message || "Failed to load demo");
    } finally {
      setSeeding(false);
    }
  };

  const openCreate = () => { setEditingRule(null); setDrawerOpen(true); };
  const openEdit   = (rule) => { setEditingRule(rule); setDrawerOpen(true); };
  const closeDrawer = () => { setDrawerOpen(false); setEditingRule(null); };
  const handleSaved = async () => { closeDrawer(); await fetchAll(); };

  const handleToggle = async (rule) => {
    try {
      const res = await toggleRule(rule.id);
      setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, is_active: res.is_active } : r));
    } catch (e) { message.error(e.message); }
  };

  const handleDelete = async (rule) => {
    try {
      await deleteRule(rule.id);
      message.success("Rule deleted");
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
    } catch (e) { message.error(e.message); }
  };

  const filtered = rules.filter((r) => {
    if (filterStatus === "active"   && !r.is_active) return false;
    if (filterStatus === "inactive" &&  r.is_active) return false;
    if (search) {
      const q = search.toLowerCase();
      return r.name.toLowerCase().includes(q) || r.document_type.toLowerCase().includes(q);
    }
    return true;
  });

  const activeCount   = rules.filter((r) =>  r.is_active).length;
  const inactiveCount = rules.filter((r) => !r.is_active).length;

  const columns = [
    {
      title: "Rule name",
      dataIndex: "name",
      key: "name",
      ellipsis: true,
      render: (name, record) => (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="rb-row-dot" style={{ background: accentColor(record.actions?.decision) }} />
          <span className="rb-rule-name-link" onClick={() => openEdit(record)}>{name}</span>
        </div>
      ),
    },
    {
      title: "Document type",
      dataIndex: "document_type",
      key: "document_type",
      width: 150,
      render: (t) => <Tag style={{ margin: 0 }}>{t}</Tag>,
      filters: [...new Set(rules.map((r) => r.document_type))].map((t) => ({ text: t, value: t })),
      onFilter: (v, r) => r.document_type === v,
    },
    {
      title: "Priority",
      dataIndex: "priority",
      key: "priority",
      width: 90,
      sorter: (a, b) => a.priority - b.priority,
      defaultSortOrder: "ascend",
      render: (p) => <span style={{ fontFamily: "monospace", fontSize: 13, color: "var(--text-secondary, #888)" }}>P{p}</span>,
    },
    {
      title: "Decision",
      dataIndex: "actions",
      key: "decision",
      width: 150,
      render: (actions) => <DecisionBadge decision={actions?.decision} />,
      filters: DECISIONS.map((d) => ({ text: d.label, value: d.value })),
      onFilter: (v, r) => r.actions?.decision === v,
    },
    {
      title: "Conditions",
      key: "conditions",
      width: 110,
      render: (_, record) => {
        const n = countConditions(record.conditions);
        return <span style={{ fontSize: 12, color: "var(--text-secondary, #888)" }}>{n} condition{n !== 1 ? "s" : ""}</span>;
      },
    },
    {
      title: "Status",
      dataIndex: "is_active",
      key: "is_active",
      width: 90,
      render: (active, record) => (
        <Tooltip title={active ? "Disable rule" : "Enable rule"}>
          <Switch size="small" checked={active} onChange={() => handleToggle(record)} />
        </Tooltip>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      align: "center",
      render: (_, record) => (
        <Space size={2}>
          <Tooltip title="Edit rule">
            <Button size="small" type="text" icon={<EditOutlined />} onClick={() => openEdit(record)} />
          </Tooltip>
          <Popconfirm title="Delete this rule?" description="This action cannot be undone."
            onConfirm={() => handleDelete(record)} okType="danger" okText="Delete">
            <Button size="small" type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const tabItems = [
    {
      key: "rules",
      label: (
        <span>
          <ThunderboltOutlined /> Rules
          {rules.length > 0 && (
            <Tag style={{ marginLeft: 6, fontSize: 11, lineHeight: "18px", padding: "0 6px" }}>{rules.length}</Tag>
          )}
        </span>
      ),
      children: (
        <div className="rb-rules-tab">
          {/* Toolbar above table */}
          <div className="rb-toolbar">
            <Input
              prefix={<SearchOutlined style={{ color: "var(--text-secondary, #aaa)" }} />}
              placeholder="Search rules by name or document typeâ€¦"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              style={{ width: 280 }}
            />
            <Select
              value={filterStatus}
              onChange={setFilterStatus}
              style={{ width: 150 }}
              options={[
                { label: `All (${rules.length})`,       value: "all" },
                { label: `Active (${activeCount})`,     value: "active" },
                { label: `Disabled (${inactiveCount})`, value: "inactive" },
              ]}
            />
            <div style={{ flex: 1 }} />
            <Tooltip title="Load 6 demo rules for the 1003 Uniform Residential Loan Application">
              <Button icon={<BulbOutlined />} onClick={seedDemo} loading={seeding}>Load 1003 demo</Button>
            </Tooltip>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              Add rule
            </Button>
          </div>

          {/* Table */}
          <Table
            className="rb-table"
            dataSource={filtered}
            columns={columns}
            rowKey="id"
            loading={loading}
            size="middle"
            pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false,
              showTotal: (total) => `${total} rule${total !== 1 ? "s" : ""}` }}
            locale={{
              emptyText: (
                <div className="rb-table-empty">
                  <ThunderboltOutlined style={{ fontSize: 40, opacity: 0.2, marginBottom: 12 }} />
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>No rules yet</div>
                  <div style={{ fontSize: 13, color: "var(--text-secondary, #888)", marginBottom: 16 }}>
                    Rules automate decisions based on extracted document field values.
                  </div>
                  <Space>
                    <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Create your first rule</Button>
                    <Button icon={<BulbOutlined />} onClick={seedDemo} loading={seeding}>Load 1003 demo</Button>
                  </Space>
                </div>
              ),
            }}
          />
        </div>
      ),
    },
    {
      key: "test",
      label: <span><PlayCircleOutlined /> Test Engine</span>,
      children: <TestPanel schemas={schemas} />,
    },
  ];

  return (
    <div className="rb-page">
      {/* Page header */}
      <div className="rb-page-header">
        <div className="rb-page-title">
          <div className="rb-page-title-icon"><ThunderboltFilled /></div>
          <div>
            <Title level={4} style={{ margin: 0, lineHeight: 1.2 }}>Rule Engine</Title>
            <div className="rb-stats-row" style={{ marginTop: 3 }}>
              <span className="rb-stat-chip total">{rules.length} rule{rules.length !== 1 ? "s" : ""}</span>
              <span className="rb-stat-chip active">
                <CheckCircleFilled style={{ fontSize: 10 }} />{activeCount} active
              </span>
              {inactiveCount > 0 && (
                <span className="rb-stat-chip inactive">{inactiveCount} disabled</span>
              )}
            </div>
          </div>
        </div>
        <Button icon={<ReloadOutlined />} onClick={fetchAll} loading={loading}>Refresh</Button>
      </div>

      {/* Main content */}
      <div className="rb-content">
        <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} className="rb-main-tabs" />
      </div>

      {/* Rule Editor Drawer */}
      <Drawer
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{
              width: 28, height: 28, borderRadius: 8,
              background: "linear-gradient(135deg, #2f54eb 0%, #722ed1 100%)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#fff", fontSize: 13, flexShrink: 0,
            }}>
              {editingRule ? <EditOutlined /> : <PlusOutlined />}
            </span>
            <span>{editingRule ? "Edit rule" : "Create new rule"}</span>
            {editingRule && <Tag style={{ marginLeft: 4, fontSize: 11 }}>{editingRule.document_type}</Tag>}
          </div>
        }
        open={drawerOpen}
        onClose={closeDrawer}
        width={560}
        destroyOnClose
        styles={{ body: { padding: 0, overflow: "auto" } }}
        footer={null}
      >
        <div style={{ padding: "0 24px 24px" }}>
          <RuleEditor
            rule={editingRule}
            schemas={schemas}
            onSaved={handleSaved}
            onCancel={closeDrawer}
          />
        </div>
      </Drawer>
    </div>
  );
}
