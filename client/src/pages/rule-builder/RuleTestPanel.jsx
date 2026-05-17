import {
  CheckCircleFilled,
  CloseCircleFilled,
  LoadingOutlined,
  PlayCircleOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Collapse,
  Input,
  message,
  Select,
  Tag,
} from "antd";
import { useState } from "react";
import { testRules } from "../../services/documentService";
import { RULES } from "../../constants/labels.js";
import { DecisionBadge } from "./shared";

const EVAL_MODES = [
  { label: RULES.EVAL_MODES.FIRST_MATCH, value: "FIRST_MATCH" },
  { label: RULES.EVAL_MODES.ALL_MATCH,   value: "ALL_MATCH" },
];

const CONFLICT_STRATEGIES = [
  { label: RULES.CONFLICT_STRATEGIES.PRIORITY.LABEL,        value: "PRIORITY_BASED",     description: RULES.CONFLICT_STRATEGIES.PRIORITY.DESC },
  { label: RULES.CONFLICT_STRATEGIES.ACTION_WEIGHTED.LABEL, value: "ACTION_WEIGHTED",    description: RULES.CONFLICT_STRATEGIES.ACTION_WEIGHTED.DESC },
  { label: RULES.CONFLICT_STRATEGIES.MOST_SPECIFIC.LABEL,   value: "MOST_SPECIFIC_RULE", description: RULES.CONFLICT_STRATEGIES.MOST_SPECIFIC.DESC },
  { label: RULES.CONFLICT_STRATEGIES.COMBINE.LABEL,         value: "COMBINE_ACTIONS",    description: RULES.CONFLICT_STRATEGIES.COMBINE.DESC },
];

export default function RuleTestPanel({ schemas }) {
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
          <Select className="u-w-100pct" placeholder="Select type"
            options={Object.keys(schemas).map((t) => ({ label: t, value: t }))}
            onChange={handleDocTypeChange} showSearch value={docType} />
        </div>
        <div>
          <div className="rb-field-label">Evaluation mode</div>
          <Select className="u-w-100pct" value={mode} onChange={setMode} options={EVAL_MODES} />
        </div>
        <div>
          <div className="rb-field-label">Conflict strategy</div>
          <Select className="u-w-100pct" value={strategy} onChange={setStrategy}
            options={CONFLICT_STRATEGIES.map((s) => ({ label: s.label, value: s.value }))} />
        </div>
      </div>

      <div>
        <div className="rb-field-label">
          Extracted fields (JSON)
          {docType && <span className="u-rb-field-label"> edit values to test different scenarios</span>}
        </div>
        <Input.TextArea rows={5} value={fieldsJson} onChange={(e) => setFieldsJson(e.target.value)}
          style={{ fontFamily: "'Fira Code', monospace", fontSize: 12 }}
          placeholder='{"credit_score": 720, "dti_ratio": 0.32}' />
      </div>

      <Button type="primary" icon={loading ? <LoadingOutlined /> : <PlayCircleOutlined />}
        loading={loading} onClick={run} disabled={!docType} size="large" className="u-align-self-flex-start">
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
              <div className="u-ml-16">
                <div className="rb-test-decision-label">Winning rule</div>
                <div className="u-rb-test-decision-lab">{result.winning_rule}</div>
              </div>
            )}
            <div className="u-ml-auto">
              <span className="u-ui-84">
                {result.rules_evaluated} evaluated  {result.matched_rule_count} matched
              </span>
            </div>
          </div>
          {result.matched_rule_count > 0 && (
            <div className="rb-test-result-body">
              <div className="u-rb-test-result-body">Matched rules</div>
              {(result.matched_rules || []).filter((r) => r.matched).map((r) => (
                <div key={r.rule_id} className={`rb-matched-rule${r.rule_id === result.winning_rule ? " winner" : ""}`}>
                  <div className="u-ui-61">
                    <div className="rb-matched-rule-name">
                      {r.rule_id === result.winning_rule && <Tag color="success" className="u-rb-matched-rule-name">Winner</Tag>}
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
                  label: <span className="u-fs-12">Conflict resolution explanation</span>,
                  children: <pre className="u-ui-83">{JSON.stringify(result.conflict_resolution.explanation, null, 2)}</pre>,
                }]} />
              )}
            </div>
          )}
          {result.matched_rule_count === 0 && (
            <div className="u-ui-82">
              No rules matched for the provided field values.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
