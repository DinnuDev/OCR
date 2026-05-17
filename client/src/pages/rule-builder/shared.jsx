/* eslint-disable react-refresh/only-export-components */
import {
  CheckCircleFilled,
  CloseCircleFilled,
  ExclamationCircleFilled,
  WarningFilled,
} from "@ant-design/icons";
import { RULES } from "../../constants/labels.js";
import "./RuleBuilder.css";

export const DECISIONS = [
  { label: RULES.DECISIONS.APPROVE,       value: "approve",       color: "#389e0d" },
  { label: RULES.DECISIONS.REJECT,        value: "reject",        color: "#cf1322" },
  { label: RULES.DECISIONS.FLAG,          value: "flag",          color: "#ad6800" },
  { label: RULES.DECISIONS.MANUAL_REVIEW, value: "manual_review", color: "#d46b08" },
  { label: RULES.DECISIONS.PASS,          value: "pass",          color: "#389e0d" },
];

export function decisionKey(decision) {
  if (!decision) return "default";
  const d = String(decision).toLowerCase();
  if (d === "reject")                  return "reject";
  if (d === "manual_review")           return "manual_review";
  if (d === "flag")                    return "flag";
  if (d === "approve" || d === "pass") return "approve";
  return "default";
}

export function accentColor(decision) {
  const map = {
    reject: "#ff4d4f", manual_review: "#fa8c16",
    flag: "#faad14", approve: "#52c41a", default: "#2f54eb",
  };
  return map[decisionKey(decision)] || map.default;
}

export function countConditions(cond) {
  if (!cond) return 0;
  const mode = "all" in cond ? "all" : "any";
  return (cond[mode] || []).reduce((acc, c) => {
    if ("all" in c || "any" in c) return acc + countConditions(c);
    return acc + 1;
  }, 0);
}

export function renderCondNode(node, depth) {
  if (!node) return null;
  if ("all" in node || "any" in node) {
    const mode = "all" in node ? "all" : "any";
    const kids = node[mode] || [];
    return (
      <div className="rb-cond-group" style={{ marginLeft: depth * 14 }}>
        <span className={`rb-cond-mode rb-cond-mode-${mode}`}>{mode.toUpperCase()}</span>
        <span className="rb-cond-mode-desc">{mode === "all" ? " all must pass" : " any must pass"}</span>
        <div className="rb-cond-children">
          {kids.map((c, i) => <div key={i}>{renderCondNode(c, depth + 1)}</div>)}
          {kids.length === 0 && <span className="rb-cond-empty">empty group</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="rb-cond-leaf" style={{ marginLeft: depth * 14 }}>
      <code className="rb-cond-field">{node.field || ""}</code>
      <span className="rb-cond-op">{node.operator}</span>
      <code className="rb-cond-val">{String(node.value ?? "")}</code>
    </div>
  );
}

export function DecisionBadge({ decision }) {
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
