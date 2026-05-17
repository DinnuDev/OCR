import {
  DeleteOutlined,
  MinusCircleOutlined,
  PlusOutlined,
  SisternodeOutlined,
} from "@ant-design/icons";
import { Button, Input, Radio, Select, Tooltip } from "antd";
import { RULES } from "../../constants/labels.js";

const OPERATORS = [
  { label: RULES.OPERATORS.EQUALS,      value: "==" },
  { label: RULES.OPERATORS.NOT_EQUALS,  value: "!=" },
  { label: RULES.OPERATORS.GREATER,     value: ">" },
  { label: RULES.OPERATORS.GREATER_EQ,  value: ">=" },
  { label: RULES.OPERATORS.LESS,        value: "<" },
  { label: RULES.OPERATORS.LESS_EQ,     value: "<=" },
  { label: RULES.OPERATORS.IN,          value: "in" },
  { label: RULES.OPERATORS.NOT_IN,      value: "not_in" },
  { label: RULES.OPERATORS.CONTAINS,    value: "contains" },
  { label: RULES.OPERATORS.STARTS_WITH, value: "starts_with" },
  { label: RULES.OPERATORS.ENDS_WITH,   value: "ends_with" },
];

export function LeafRow({ cond, path, onChange, onRemove, fields }) {
  const update = (k, v) => onChange(path, { ...cond, [k]: v });
  return (
    <div className="rb-leaf">
      <div className="rb-leaf-field">
        <Select size="small" className="u-w-100pct" placeholder="Field"
          value={cond.field || undefined} onChange={(v) => update("field", v)}
          showSearch options={fields.map((f) => ({ label: f, value: f }))}
          allowClear popupMatchSelectWidth={false} />
      </div>
      <div className="rb-leaf-op">
        <Select size="small" className="u-w-100pct" placeholder="Operator"
          value={cond.operator || undefined} onChange={(v) => update("operator", v)}
          options={OPERATORS} popupMatchSelectWidth={false} />
      </div>
      <div className="rb-leaf-value">
        <Input size="small" className="u-w-100pct" placeholder="Value"
          value={cond.value ?? ""} onChange={(e) => update("value", e.target.value)} />
      </div>
      <Tooltip title="Remove condition">
        <Button size="small" type="text" danger icon={<MinusCircleOutlined />}
          onClick={() => onRemove(path)} className="u-shrink-0" />
      </Tooltip>
    </div>
  );
}

export default function ConditionGroup({ cond, path, onChange, onRemove, fields, depth = 0 }) {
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
        <span className="u-ui-90">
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
          <div className="u-ui-89">
            No conditions yet  add one below
          </div>
        )}
      </div>
      <div className="rb-cond-group-footer">
        <Button size="small" icon={<PlusOutlined />} onClick={addLeaf} className="u-fs-12">Add condition</Button>
        <Button size="small" icon={<SisternodeOutlined />} onClick={addGroup} className="u-fs-12">Add group</Button>
      </div>
    </div>
  );

  if (depth > 0) return <div className="rb-cond-group-nested">{inner}</div>;
  return inner;
}
