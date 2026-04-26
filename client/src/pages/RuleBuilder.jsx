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
  RestOutlined,
  SearchOutlined,
  SortAscendingOutlined,
  AppstoreOutlined,
  BarsOutlined,
  TableOutlined,
  ThunderboltFilled,
  ThunderboltOutlined,
  WarningFilled,
  SisternodeOutlined,
} from "@ant-design/icons";

import {
  createRule,
  deleteRule,
  getDeletedRules,
  getRules,
  getSchemas,
  purgeDocType,
  restoreDocType,
  seedGuidelines,
  softDeleteDocType,
  testRules,
  toggleRule,
  updateRule,
} from "../services/documentService";
import "./RuleBuilder.css";

const { Text, Title } = Typography;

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
            No conditions yet  add one below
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

function RuleEditor({ rule, defaultDocType, schemas, onSaved, onCancel }) {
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
      form.setFieldsValue({ priority: 100, is_active: true, document_type: defaultDocType || undefined });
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
      <div className="rb-drawer-section">
        <div className="rb-drawer-section-title">Rule details</div>
        <Form.Item name="name" label="Rule name"
          rules={[{ required: true, message: "Enter a name" }]} style={{ marginBottom: 12 }}>
          <Input placeholder="e.g. Reject  Credit Score Below 580" />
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

      <div className="rb-drawer-section">
        <Collapse ghost size="small" items={[{
          key: "json",
          label: <span style={{ fontSize: 12, color: "var(--text-secondary, #888)" }}><CodeOutlined /> Condition JSON (preview)</span>,
          children: <pre className="rb-json-preview">{JSON.stringify(conditions, null, 2)}</pre>,
        }]} />
      </div>

      <div className="rb-drawer-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="primary" loading={saving} onClick={save}>
          {rule?.id ? "Save changes" : "Create rule"}
        </Button>
      </div>
    </Form>
  );
}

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
          {docType && <span style={{ marginLeft: 8, fontWeight: 400, color: "var(--text-secondary)" }}> edit values to test different scenarios</span>}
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

function renderCondNode(node, depth) {
  if (!node) return null;
  if ("all" in node || "any" in node) {
    const mode = "all" in node ? "all" : "any";
    const kids = node[mode] || [];
    return (
      <div className="rb-cond-group" style={{ marginLeft: depth * 14 }}>
        <span className={`rb-cond-mode rb-cond-mode-${mode}`}>{mode.toUpperCase()}</span>
        <span className="rb-cond-mode-desc">{mode === "all" ? "— all must pass" : "— any must pass"}</span>
        <div className="rb-cond-children">
          {kids.map((c, i) => <div key={i}>{renderCondNode(c, depth + 1)}</div>)}
          {kids.length === 0 && <span className="rb-cond-empty">empty group</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="rb-cond-leaf" style={{ marginLeft: depth * 14 }}>
      <code className="rb-cond-field">{node.field || "—"}</code>
      <span className="rb-cond-op">{node.operator}</span>
      <code className="rb-cond-val">{String(node.value ?? "")}</code>
    </div>
  );
}

const RULE_PREVIEW = 4;

function DocTypeCard({ docType, rules, onClick, onAddRule, onDelete, onEditRule }) {
  const [showAll, setShowAll] = useState(false);
  const total    = rules.length;
  const active   = rules.filter((r) => r.is_active).length;
  const inactive = total - active;

  const breakdown = rules.reduce((acc, r) => {
    const k = decisionKey(r.actions?.decision);
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  const decisionItems = [
    { key: "approve",       label: "Approve",  color: "#52c41a" },
    { key: "reject",        label: "Reject",   color: "#ff4d4f" },
    { key: "flag",          label: "Flag",     color: "#faad14" },
    { key: "manual_review", label: "Review",   color: "#fa8c16" },
  ].filter((d) => breakdown[d.key] > 0);

  const isAll = docType === "__all__";

  return (
    <div className="rb-dt-card" onClick={onClick} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onClick()}>

      {total > 0 && (
        <span className="rb-dt-card-badge">{total}</span>
      )}
      <div className="rb-dt-card-header">
        <div className={`rb-dt-card-icon${isAll ? " rb-dt-card-icon-all" : ""}`}>
          <ThunderboltFilled />
        </div>
        <div className="rb-dt-card-title-wrap">
          <div className="rb-dt-card-title">{isAll ? "All Rules" : docType}</div>
          <div className="rb-dt-card-sub">
            {isAll ? `${[...new Set(rules.map(r => r.document_type))].length} document type${[...new Set(rules.map(r => r.document_type))].length !== 1 ? "s" : ""}` : "Document type rule set"}
          </div>
        </div>
      </div>

      <div className="rb-dt-card-stats">
        <div className="rb-dt-stat">
          <span className="rb-dt-stat-value">{total}</span>
          <span className="rb-dt-stat-label">rules</span>
        </div>
        <div className="rb-dt-stat-divider" />
        <div className="rb-dt-stat">
          <span className="rb-dt-stat-value rb-dt-stat-active">{active}</span>
          <span className="rb-dt-stat-label">active</span>
        </div>
        {inactive > 0 && (
          <>
            <div className="rb-dt-stat-divider" />
            <div className="rb-dt-stat">
              <span className="rb-dt-stat-value rb-dt-stat-inactive">{inactive}</span>
              <span className="rb-dt-stat-label">off</span>
            </div>
          </>
        )}
      </div>

      {decisionItems.length > 0 ? (
        <div className="rb-dt-card-decisions">
          {decisionItems.map((d) => (
            <span key={d.key} className="rb-dt-decision-pill">
              <span className="rb-dt-decision-dot" style={{ background: d.color }} />
              {breakdown[d.key]} {d.label}
            </span>
          ))}
        </div>
      ) : (
        <div className="rb-dt-card-empty-hint">
          {total === 0 ? "No rules yet — click to add" : "No decisions defined"}
        </div>
      )}

      {!isAll && rules.length > 0 && (
        <div className="rb-dt-card-rules" onClick={(e) => e.stopPropagation()}>
          {(showAll ? rules : rules.slice(0, RULE_PREVIEW)).map((rule) => (
            <div
              key={rule.id}
              className="rb-dt-card-rule-row"
              onClick={(e) => { e.stopPropagation(); onEditRule?.(rule); }}
              title="Click to edit rule"
            >
              <span
                className={`rb-dt-rule-dot${rule.is_active ? "" : " rb-dt-rule-dot-off"}`}
                style={{ background: rule.is_active ? accentColor(rule.actions?.decision) : undefined }}
              />
              <span className="rb-dt-rule-name">{rule.name}</span>
              <DecisionBadge decision={rule.actions?.decision} />
              {countConditions(rule.conditions) > 0 && (
                <span className="rb-dt-rule-conds" title="Condition count">
                  {countConditions(rule.conditions)}c
                </span>
              )}
            </div>
          ))}
          {rules.length > RULE_PREVIEW && (
            <button
              className="rb-dt-rules-more"
              onClick={(e) => { e.stopPropagation(); setShowAll((s) => !s); }}
            >
              {showAll
                ? "Show less"
                : `+${rules.length - RULE_PREVIEW} more rule${rules.length - RULE_PREVIEW !== 1 ? "s" : ""}`}
            </button>
          )}
        </div>
      )}

      <div className="rb-dt-card-footer">
        <span className="rb-dt-card-view-link">
          View rules <span className="rb-dt-card-arrow">&#8594;</span>
        </span>
        {!isAll && (
          <div className="rb-dt-card-actions">
            <button
              className="rb-dt-card-add-btn"
              onClick={(e) => { e.stopPropagation(); onAddRule(docType); }}
              title={`Add rule for ${docType}`}
            >
              <PlusOutlined /> <span className="rb-dt-btn-label">Add rule</span>
            </button>
            <Popconfirm
              title={`Move all rules for "${docType}" to recycle bin?`}
              onConfirm={(e) => { e?.stopPropagation?.(); onDelete(docType); }}
              onCancel={(e) => e?.stopPropagation?.()}
              okText="Move to bin"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              placement="topRight"
            >
              <button
                className="rb-dt-card-del-btn"
                onClick={(e) => e.stopPropagation()}
                title={`Delete all rules for ${docType}`}
              >
                <DeleteOutlined />
              </button>
            </Popconfirm>
          </div>
        )}
      </div>
    </div>
  );
}

function LandingGrid({ rules, schemas, loading, onSelect, onAddRule, onSoftDelete, deletedRules, onRestore, onPurge, gridSearch, gridSort, gridView, onEditRule }) {
  const allDocTypes = [...new Set([
    ...Object.keys(schemas),
    ...rules.map((r) => r.document_type),
  ])];

  const rulesByType = (dt) => rules.filter((r) => r.document_type === dt);

  const filtered = allDocTypes.filter((dt) =>
    dt.toLowerCase().includes((gridSearch || "").toLowerCase())
  );

  const sorted = [...filtered].sort((a, b) => {
    if (gridSort === "name")   return a.localeCompare(b);
    if (gridSort === "rules")  return rulesByType(b).length - rulesByType(a).length;
    if (gridSort === "active") return rulesByType(b).filter((r) => r.is_active).length - rulesByType(a).filter((r) => r.is_active).length;
    return 0;
  });

  const viewMode = gridView || "card";

  if (loading) {
    return (
      <div className="rb-landing">
        <div className="rb-cards-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="rb-dt-card">
              <Skeleton active paragraph={{ rows: 4 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={viewMode === "table" ? "rb-landing rb-landing--table" : "rb-landing"}>
      {viewMode === "table" ? (
        <div className="rb-cards-table">
          <div className="rb-table-head">
            <span className="rb-table-col-name">Document Type</span>
            <span className="rb-table-col-rules">Rules</span>
            <span className="rb-table-col-active">Active</span>
            <span className="rb-table-col-inactive">Off</span>
            <span className="rb-table-col-conditions">Conditions</span>
            <span className="rb-table-col-decisions">Decisions</span>
            <span className="rb-table-col-actions"></span>
          </div>
          <div className="rb-table-body">
          <div
            className="rb-table-row rb-table-row-new"
            onClick={() => onAddRule(null)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && onAddRule(null)}
          >
            <span className="rb-table-col-name"><PlusOutlined style={{ marginRight: 6 }} />New Rule</span>
            <span className="rb-table-col-rules">—</span>
            <span className="rb-table-col-active">—</span>
            <span className="rb-table-col-inactive">—</span>
            <span className="rb-table-col-conditions">—</span>
            <span className="rb-table-col-decisions"></span>
            <span className="rb-table-col-actions"></span>
          </div>
          {sorted.map((dt) => {
            const dtRules = rulesByType(dt);
            const activeCount   = dtRules.filter((r) => r.is_active).length;
            const inactiveCount = dtRules.length - activeCount;
            const totalConds    = dtRules.reduce((sum, r) => sum + countConditions(r.conditions), 0);
            const breakdown = dtRules.reduce((acc, r) => {
              const k = decisionKey(r.actions?.decision);
              acc[k] = (acc[k] || 0) + 1;
              return acc;
            }, {});
            const decisionPills = [
              { key: "approve",       label: "Approve", color: "#52c41a" },
              { key: "reject",        label: "Reject",  color: "#ff4d4f" },
              { key: "flag",          label: "Flag",    color: "#faad14" },
              { key: "manual_review", label: "Review",  color: "#fa8c16" },
            ].filter((d) => breakdown[d.key] > 0);
            return (
              <div key={dt} className="rb-table-row" onClick={() => onSelect(dt)}>
                <span className="rb-table-col-name">{dt}</span>
                <span className="rb-table-col-rules">{dtRules.length}</span>
                <span className="rb-table-col-active">{activeCount}</span>
                <span className="rb-table-col-inactive" style={{ color: inactiveCount > 0 ? "#8c8c8c" : "transparent" }}>{inactiveCount || 0}</span>
                <span className="rb-table-col-conditions" style={{ color: "var(--text-secondary, #888)" }}>{totalConds > 0 ? totalConds : "—"}</span>
                <span className="rb-table-col-decisions">
                  {decisionPills.length > 0 ? (
                    <span className="rb-table-decisions">
                      {decisionPills.map((d) => (
                        <span key={d.key} className="rb-table-decision-pill">
                          <span className="rb-table-decision-dot" style={{ background: d.color }} />
                          {breakdown[d.key]} {d.label}
                        </span>
                      ))}
                    </span>
                  ) : <span style={{ color: "var(--text-secondary, #888)", fontSize: 12 }}>—</span>}
                </span>
                <span className="rb-table-col-actions" onClick={(e) => e.stopPropagation()}>
                  <button className="rb-dt-card-add-btn" onClick={() => onAddRule(dt)}>
                    <PlusOutlined /><span className="rb-dt-btn-label">Add rule</span>
                  </button>
                  <button className="rb-dt-card-del-btn" onClick={() => onSoftDelete(dt)}>
                    <DeleteOutlined />
                  </button>
                </span>
              </div>
            );
          })}
          </div>
        </div>
      ) : (
        <div className={viewMode === "list" ? "rb-cards-list" : "rb-cards-grid"}>

          <div className="rb-dt-card rb-dt-card-new"
            onClick={() => onAddRule(null)} role="button" tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && onAddRule(null)}>
            <div className="rb-dt-card-new-icon">
              <PlusOutlined />
            </div>
            <div className="rb-dt-card-new-label">New Rule</div>
            <div className="rb-dt-card-new-hint">Create from scratch</div>
          </div>
          {sorted.map((dt) => (
            <DocTypeCard
              key={dt}
              docType={dt}
              rules={rulesByType(dt)}
              onClick={() => onSelect(dt)}
              onAddRule={onAddRule}
              onDelete={onSoftDelete}
              onEditRule={onEditRule}
            />
          ))}
        </div>
      )}

      {deletedRules && deletedRules.length > 0 && (
        <div className="rb-recycle-section">
          <div className="rb-recycle-header">
            <DeleteOutlined className="rb-recycle-icon" />
            <span className="rb-recycle-title">Recycle Bin</span>
            <span className="rb-recycle-count">{deletedRules.length} rule{deletedRules.length !== 1 ? "s" : ""}</span>
          </div>
          <div className="rb-recycle-grid">
            {Object.entries(
              deletedRules.reduce((acc, r) => {
                acc[r.document_type] = acc[r.document_type] || [];
                acc[r.document_type].push(r);
                return acc;
              }, {})
            ).map(([dt, dtRules]) => (
              <div key={dt} className="rb-recycle-card">
                <div className="rb-recycle-card-type">{dt}</div>
                <div className="rb-recycle-card-count">{dtRules.length} rule{dtRules.length !== 1 ? "s" : ""} · inactive</div>
                <div className="rb-recycle-card-actions">
                  <Button
                    size="small"
                    icon={<RestOutlined />}
                    onClick={() => onRestore(dt)}
                    className="rb-recycle-restore-btn"
                  >
                    Restore
                  </Button>
                  <Popconfirm
                    title={`Permanently delete all rules for "${dt}"?`}
                    description="This cannot be undone."
                    onConfirm={() => onPurge(dt)}
                    okText="Delete permanently"
                    okButtonProps={{ danger: true }}
                    cancelText="Cancel"
                    placement="topRight"
                  >
                    <Button
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      className="rb-recycle-purge-btn"
                    >
                      Delete
                    </Button>
                  </Popconfirm>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function RuleBuilder() {
  const [rules, setRules]             = useState([]);
  const [schemas, setSchemas]         = useState({});
  const [loading, setLoading]         = useState(true);
  const [drawerOpen, setDrawerOpen]   = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [drawerDocType, setDrawerDocType] = useState(null);
  const [search, setSearch]           = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedDocType, setSelectedDocType] = useState(undefined);
  const [deletedRules, setDeletedRules] = useState([]);
  const [gridSearch, setGridSearch]   = useState("");
  const [gridSort, setGridSort]       = useState("name");
  const [gridView, setGridView]       = useState("card");

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rr, sr, dr] = await Promise.all([getRules(), getSchemas(), getDeletedRules()]);
      setRules(rr.rules || []);
      setSchemas(sr || {});
      setDeletedRules(dr.rules || []);
    } catch (e) {
      message.error(e.message || "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    seedGuidelines().catch(() => {}).finally(() => fetchAll());
  }, [fetchAll]);

  const openCreate = (docType = null) => {
    setDrawerDocType(docType);
    setEditingRule(null);
    setDrawerOpen(true);
  };
  const openEdit   = (rule) => { setDrawerDocType(null); setEditingRule(rule); setDrawerOpen(true); };
  const closeDrawer = () => { setDrawerOpen(false); setEditingRule(null); setDrawerDocType(null); };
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

  const handleSoftDelete = async (docType) => {
    try {
      const res = await softDeleteDocType(docType);
      message.success(`Moved ${res.soft_deleted} rule${res.soft_deleted !== 1 ? "s" : ""} to recycle bin`);
      await fetchAll();
    } catch (e) { message.error(e.message); }
  };

  const handleRestore = async (docType) => {
    try {
      const res = await restoreDocType(docType);
      message.success(`Restored ${res.restored} rule${res.restored !== 1 ? "s" : ""} for "${docType}"`);
      await fetchAll();
    } catch (e) { message.error(e.message); }
  };

  const handlePurge = async (docType) => {
    try {
      const res = await purgeDocType(docType);
      message.success(`Permanently deleted ${res.purged} rule${res.purged !== 1 ? "s" : ""} for "${docType}"`);
      setDeletedRules((prev) => prev.filter((r) => r.document_type !== docType));
    } catch (e) { message.error(e.message); }
  };

  const handleSelectDocType = (dt) => {
    setSelectedDocType(dt === undefined ? undefined : dt);  
    setSearch("");
    setFilterStatus("all");
  };

  const tableRules = rules.filter((r) => {
    if (selectedDocType !== null && selectedDocType !== undefined && r.document_type !== selectedDocType) return false;
    if (filterStatus === "active"   && !r.is_active) return false;
    if (filterStatus === "inactive" &&  r.is_active) return false;
    if (search) {
      const q = search.toLowerCase();
      return r.name.toLowerCase().includes(q) || r.document_type.toLowerCase().includes(q);
    }
    return true;
  });

  const totalCount    = selectedDocType !== null && selectedDocType !== undefined
    ? rules.filter((r) => r.document_type === selectedDocType).length
    : rules.length;
  const activeCount   = (selectedDocType !== null && selectedDocType !== undefined
    ? rules.filter((r) => r.document_type === selectedDocType)
    : rules).filter((r) =>  r.is_active).length;
  const inactiveCount = totalCount - activeCount;

  const isInTableView = selectedDocType !== undefined;
  const tableTitle    = selectedDocType === null ? "All Rules" : selectedDocType;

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

    ...(selectedDocType === null ? [{
      title: "Document type",
      dataIndex: "document_type",
      key: "document_type",
      width: 150,
      render: (t) => <Tag style={{ margin: 0 }}>{t}</Tag>,
      filters: [...new Set(rules.map((r) => r.document_type))].map((t) => ({ text: t, value: t })),
      onFilter: (v, r) => r.document_type === v,
    }] : []),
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

  return (
    <div className="rb-page">

      <div className="rb-page-header">
        <div className="rb-page-title">
          <div className="rb-page-title-icon"><ThunderboltFilled /></div>
          <div>
            <Title level={4} style={{ margin: 0, lineHeight: 1.2 }}>Rule Engine</Title>
            <div className="rb-stats-row" style={{ marginTop: 3 }}>
              <span className="rb-stat-chip total">{rules.length} rule{rules.length !== 1 ? "s" : ""}</span>
              <span className="rb-stat-chip active">
                <CheckCircleFilled style={{ fontSize: 10 }} />{rules.filter(r => r.is_active).length} active
              </span>
              {rules.filter(r => !r.is_active).length > 0 && (
                <span className="rb-stat-chip inactive">{rules.filter(r => !r.is_active).length} disabled</span>
              )}
            </div>
          </div>
        </div>
        {isInTableView ? (
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchAll} loading={loading} />
          </Space>
        ) : (
          <Space align="center">
            <Input
              prefix={<SearchOutlined style={{ color: "var(--text-secondary, #aaa)" }} />}
              placeholder="Search types…"
              value={gridSearch}
              onChange={(e) => setGridSearch(e.target.value)}
              allowClear
              style={{ width: 180 }}
              size="small"
            />
            <Select
              value={gridSort}
              onChange={setGridSort}
              suffixIcon={<SortAscendingOutlined />}
              popupMatchSelectWidth={false}
              size="small"
              style={{ width: 150 }}
              options={[
                { value: "name",   label: "Sort: Name" },
                { value: "rules",  label: "Sort: Most rules" },
                { value: "active", label: "Sort: Most active" },
              ]}
            />
            <div className="rb-landing-view-toggle">
              <button
                className={`rb-view-btn${gridView === "table" ? " rb-view-btn-active" : ""}`}
                onClick={() => setGridView("table")}
                title="Table view"
              >
                <TableOutlined />
              </button>
              <button
                className={`rb-view-btn${gridView === "card" ? " rb-view-btn-active" : ""}`}
                onClick={() => setGridView("card")}
                title="Card view"
              >
                <AppstoreOutlined />
              </button>
              <button
                className={`rb-view-btn${gridView === "list" ? " rb-view-btn-active" : ""}`}
                onClick={() => setGridView("list")}
                title="List view"
              >
                <BarsOutlined />
              </button>
            </div>
            <Button icon={<ReloadOutlined />} onClick={fetchAll} loading={loading}>Refresh</Button>
          </Space>
        )}
      </div>

      {isInTableView && (
        <div className="rb-breadcrumb">
          <button className="rb-breadcrumb-back" onClick={() => setSelectedDocType(undefined)}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
              <path d="M9 2L4 7L9 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Rule Sets
          </button>
          <span className="rb-breadcrumb-sep">›</span>
          <span className="rb-breadcrumb-current">{tableTitle}</span>
        </div>
      )}

      {!isInTableView ? (

        <div className="rb-content">
          <LandingGrid
            rules={rules}
            schemas={schemas}
            loading={loading}
            onSelect={handleSelectDocType}
            onAddRule={openCreate}
            onSoftDelete={handleSoftDelete}
            deletedRules={deletedRules}
            onRestore={handleRestore}
            onPurge={handlePurge}
            gridSearch={gridSearch}
            gridSort={gridSort}
            gridView={gridView}
            onEditRule={openEdit}
          />
        </div>
      ) : (

        <div className="rb-content">
          <div className="rb-rules-tab">
            <div className="rb-toolbar">
              <Input
                prefix={<SearchOutlined style={{ color: "var(--text-secondary, #aaa)" }} />}
                placeholder={`Search in ${tableTitle}…`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                allowClear
                className="rb-toolbar-search"
              />
              <Select
                value={filterStatus}
                onChange={setFilterStatus}
                className="rb-toolbar-filter"
                options={[
                  { label: `All (${totalCount})`,       value: "all" },
                  { label: `Active (${activeCount})`,   value: "active" },
                  { label: `Disabled (${inactiveCount})`, value: "inactive" },
                ]}
              />
              <div className="rb-toolbar-spacer" />
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => openCreate(selectedDocType)}
              >
                Add rule
              </Button>
            </div>

            <Table
              className="rb-table"
              dataSource={tableRules}
              columns={columns}
              rowKey="id"
              loading={loading}
              size="middle"
              scroll={{ x: "max-content" }}
              expandable={{
                expandedRowRender: (record) => (
                  <div className="rb-row-expand">
                    <div className="rb-row-expand-label">Conditions</div>
                    {record.conditions
                      ? renderCondNode(record.conditions, 0)
                      : <span className="rb-cond-empty">No conditions defined</span>}
                  </div>
                ),
                rowExpandable: () => true,
              }}
              pagination={{
                pageSize: 20, hideOnSinglePage: true, showSizeChanger: false,
                showTotal: (total) => `${total} rule${total !== 1 ? "s" : ""}`,
              }}
              locale={{
                emptyText: (
                  <div className="rb-table-empty">
                    <ThunderboltOutlined style={{ fontSize: 40, opacity: 0.2, marginBottom: 12 }} />
                    <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>No rules for {tableTitle}</div>
                    <div style={{ fontSize: 13, color: "var(--text-secondary, #888)", marginBottom: 16 }}>
                      Add your first rule to start automating decisions.
                    </div>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => openCreate(selectedDocType)}>
                      Add rule
                    </Button>
                  </div>
                ),
              }}
            />
          </div>
        </div>
      )}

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
            {(editingRule?.document_type || drawerDocType) && (
              <Tag style={{ marginLeft: 4, fontSize: 11 }}>
                {editingRule?.document_type || drawerDocType}
              </Tag>
            )}
          </div>
        }
        open={drawerOpen}
        onClose={closeDrawer}
        width={560}
        rootClassName="rb-drawer-root"
        destroyOnClose
        styles={{ body: { padding: 0, overflow: "auto" } }}
        footer={null}
      >
        <div style={{ padding: "0 24px 24px" }}>
          <RuleEditor
            rule={editingRule}
            defaultDocType={drawerDocType}
            schemas={schemas}
            onSaved={handleSaved}
            onCancel={closeDrawer}
          />
        </div>
      </Drawer>
    </div>
  );
}
