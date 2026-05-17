import { Button, Drawer, Form, Input, Select, Space, Tag } from "antd";
import { WORKFLOWS } from "../../constants/labels.js";

const { Option } = Select;

const NODE_TYPES_META = {
  rule:          { label: WORKFLOWS.NODE_TYPES.RULE },
  rule_set:      { label: WORKFLOWS.NODE_TYPES.RULE_SET },
  decision:      { label: WORKFLOWS.NODE_TYPES.DECISION },
  action:        { label: WORKFLOWS.NODE_TYPES.ACTION },
  human:         { label: WORKFLOWS.NODE_TYPES.HUMAN },
  end:           { label: WORKFLOWS.NODE_TYPES.END },
  doc_type_eval: { label: WORKFLOWS.NODE_TYPES.DOC_EVAL },
  branch:        { label: "Conditional Branch" },
};

const EVAL_MODES = [
  { label: WORKFLOWS.EVAL_MODES.FIRST_MATCH, value: "FIRST_MATCH" },
  { label: WORKFLOWS.EVAL_MODES.ALL_MATCH,   value: "ALL_MATCH" },
];

const CONFLICT_STRATEGIES = [
  { label: WORKFLOWS.CONFLICT_STRATEGIES.PRIORITY.LABEL,        value: "PRIORITY_BASED",     description: WORKFLOWS.CONFLICT_STRATEGIES.PRIORITY.DESC },
  { label: WORKFLOWS.CONFLICT_STRATEGIES.ACTION_WEIGHTED.LABEL, value: "ACTION_WEIGHTED",    description: WORKFLOWS.CONFLICT_STRATEGIES.ACTION_WEIGHTED.DESC },
  { label: WORKFLOWS.CONFLICT_STRATEGIES.MOST_SPECIFIC.LABEL,   value: "MOST_SPECIFIC_RULE", description: WORKFLOWS.CONFLICT_STRATEGIES.MOST_SPECIFIC.DESC },
  { label: WORKFLOWS.CONFLICT_STRATEGIES.COMBINE.LABEL,         value: "COMBINE_ACTIONS",    description: WORKFLOWS.CONFLICT_STRATEGIES.COMBINE.DESC },
];

const RULE_DECISION_COLOR = {
  reject: "red", manual_review: "orange", flag: "gold", approve: "green", no_match: "default",
};

const RULE_SET_OUTCOMES = ["approve", "reject", "manual_review", "flag", "no_match"];

export default function NodeDrawer({ open, onClose, readonly, form, rules, editingNode, onSave }) {
  return (
    <Drawer
      title={`${readonly ? "View" : "Edit"} Node  ${editingNode?.id || ""}`}
      open={open}
      onClose={onClose}
      width={420}
      footer={
        <Space className="u-fl-right">
          <Button onClick={onClose}>{readonly ? "Close" : "Cancel"}</Button>
          {!readonly && (
            <Button type="primary" onClick={onSave}>Apply</Button>
          )}
        </Space>
      }
    >
      <Form form={form} layout="vertical" disabled={readonly}>
        <Form.Item label="Label" name="label">
          <Input />
        </Form.Item>
        <Form.Item label="Type" name="nodeType">
          <Select disabled>
            {Object.entries(NODE_TYPES_META).map(([k, v]) => (
              <Option key={k} value={k}>{v.label}</Option>
            ))}
          </Select>
        </Form.Item>

        <Form.Item noStyle shouldUpdate={(prev, cur) => prev.nodeType !== cur.nodeType}>
          {({ getFieldValue }) => {
            const t = getFieldValue("nodeType");
            return (
              <>
                {t === "rule" && (
                  <Form.Item label="Rule" name="rule_id" rules={[{ required: true, message: "Select a rule" }]}>
                    <Select showSearch optionFilterProp="children" placeholder="Select rule">
                      {rules.map((r) => <Option key={r.id} value={r.id}>{r.name}</Option>)}
                    </Select>
                  </Form.Item>
                )}
                {t === "rule_set" && (
                  <>
                    <Form.Item
                      label="Rules in set"
                      name="rule_ids"
                      rules={[{ required: true, type: "array", min: 1, message: "Select at least one rule" }]}
                      extra="All selected rules are evaluated together as a group."
                    >
                      <Select
                        mode="multiple"
                        showSearch
                        optionFilterProp="children"
                        placeholder="Select one or more rules"
                        allowClear
                      >
                        {rules.map((r) => (
                          <Option key={r.id} value={r.id}>
                            {r.name}
                            {r.document_type && (
                              <Tag className="u-ml-4 u-fs-10">{r.document_type}</Tag>
                            )}
                          </Option>
                        ))}
                      </Select>
                    </Form.Item>
                    <Form.Item label="Evaluation mode" name="eval_mode">
                      <Select options={EVAL_MODES} />
                    </Form.Item>
                    <Form.Item label="Conflict strategy" name="conflict_strategy">
                      <Select
                        options={CONFLICT_STRATEGIES.map((cs) => ({
                          label: cs.label,
                          value: cs.value,
                          title: cs.description,
                        }))}
                      />
                    </Form.Item>
                    <div className="wfb-ruleset-outcomes">
                      <span className="wfb-ruleset-outcomes-label">Edge conditions to use:</span>
                      {RULE_SET_OUTCOMES.map((o) => (
                        <Tag
                          key={o}
                          color={RULE_DECISION_COLOR[o] || "default"}
                          className="wfb-ruleset-outcome-tag"
                        >
                          {o}
                        </Tag>
                      ))}
                      <span className="wfb-ruleset-outcomes-hint">
                        Label outgoing edges with one of these values.
                      </span>
                    </div>
                  </>
                )}
                {t === "end" && (
                  <Form.Item label="Result value" name="result">
                    <Input placeholder="e.g. approved" />
                  </Form.Item>
                )}
                {t === "decision" && (
                  <Form.Item
                    label="Condition (JSON)"
                    name="condition"
                    rules={[{
                      validator: (_, v) => {
                        try { JSON.parse(v); return Promise.resolve(); }
                        catch { return Promise.reject("Invalid JSON"); }
                      },
                    }]}
                  >
                    <Input.TextArea rows={6} className="u-ui-106" />
                  </Form.Item>
                )}
                {t === "action" && (
                  <>
                    <Form.Item label="Action type" name="action_type">
                      <Select>
                        <Option value="log">Log</Option>
                        <Option value="set_field">Set field</Option>
                      </Select>
                    </Form.Item>
                    <Form.Item
                      noStyle
                      shouldUpdate={(p, c) => p.action_type !== c.action_type}
                    >
                      {({ getFieldValue: gfv }) =>
                        gfv("action_type") === "set_field" && (
                          <>
                            <Form.Item label="Field name" name="action_field">
                              <Input placeholder="field" />
                            </Form.Item>
                            <Form.Item label="Value" name="action_value">
                              <Input placeholder="value" />
                            </Form.Item>
                          </>
                        )
                      }
                    </Form.Item>
                  </>
                )}
                {t === "branch" && (
                  <>
                    <Form.Item
                      label="Field Name"
                      name="branch_field"
                      extra="e.g. confidence_score, doc_type, identified_types"
                    >
                      <Input placeholder="extracted field key" />
                    </Form.Item>
                    <Form.Item label="Operator" name="branch_operator">
                      <Select>
                        <Option value="equals">equals (=)</Option>
                        <Option value="not_equals">not equals (≠)</Option>
                        <Option value="contains">contains</Option>
                        <Option value="gt">greater than (&gt;)</Option>
                        <Option value="gte">≥ (gte)</Option>
                        <Option value="lt">less than (&lt;)</Option>
                        <Option value="lte">≤ (lte)</Option>
                      </Select>
                    </Form.Item>
                    <Form.Item
                      label="Comparison Value"
                      name="branch_value"
                      extra="Edges labelled 'true' / 'false' route based on this condition."
                    >
                      <Input placeholder="comparison value" />
                    </Form.Item>
                  </>
                )}
              </>
            );
          }}
        </Form.Item>
      </Form>
    </Drawer>
  );
}
