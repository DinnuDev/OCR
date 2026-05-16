import { CodeOutlined } from "@ant-design/icons";
import {
  Button,
  Collapse,
  Form,
  Input,
  InputNumber,
  message,
  Select,
  Switch,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { createRule, updateRule } from "../../services/documentService";
import ConditionGroup from "./ConditionBuilder";
import { DECISIONS, DecisionBadge } from "./shared";

export default function RuleEditor({ rule, defaultDocType, schemas, onSaved, onCancel }) {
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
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
          rules={[{ required: true, message: "Enter a name" }]} className="u-mb-12">
          <Input placeholder="e.g. Reject  Credit Score Below 580" />
        </Form.Item>
        <div className="rb-drawer-grid-3">
          <Form.Item name="document_type" label="Document type"
            rules={[{ required: true, message: "Required" }]} className="u-mb-0">
            <Select placeholder="Select type"
              options={Object.keys(schemas).map((t) => ({ label: t, value: t }))} showSearch />
          </Form.Item>
          <Form.Item name="priority" label="Priority" className="u-mb-0">
            <InputNumber min={0} max={9999} className="u-w-100pct" placeholder="100" />
          </Form.Item>
          <Form.Item name="is_active" label="Active" valuePropName="checked" className="u-mb-0">
            <Switch />
          </Form.Item>
        </div>
      </div>

      <div className="rb-drawer-section">
        <div className="rb-drawer-section-title">Decision / outcome</div>
        <div className="u-ui">
          <Form.Item name="decision" rules={[{ required: true, message: "Select a decision" }]}
            className="u-ui-88">
            <Select placeholder="Select decision"
              options={DECISIONS.map((d) => ({
                value: d.value,
                label: (
                  <span className="u-ui-87">
                    <span className="u-ui-86" style={{ background: d.color }} />
                    {d.label}
                  </span>
                ),
              }))} />
          </Form.Item>
          {selectedDecision && <DecisionBadge decision={selectedDecision} />}
        </div>
      </div>

      <div className="rb-drawer-section">
        <div className="u-rb-drawer-section">
          <div className="rb-drawer-section-title u-mb-0">Conditions</div>
          {fields.length === 0 && docType && (
            <span className="u-ui-85">No schema fields for "{docType}"</span>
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
          label: <span className="u-ui-80"><CodeOutlined /> Condition JSON (preview)</span>,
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
