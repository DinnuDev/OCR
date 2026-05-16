import { DeleteOutlined, PlusOutlined, ThunderboltFilled } from "@ant-design/icons";
import { Popconfirm } from "antd";
import { useState } from "react";
import { accentColor, countConditions, DecisionBadge, decisionKey } from "./shared";

const RULE_PREVIEW = 4;

export default function DocTypeCard({ docType, rules, onClick, onAddRule, onDelete, onEditRule }) {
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
            {isAll
              ? `${[...new Set(rules.map(r => r.document_type))].length} document type${[...new Set(rules.map(r => r.document_type))].length !== 1 ? "s" : ""}`
              : "Document type rule set"}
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
          {total === 0 ? "No rules yet  click to add" : "No decisions defined"}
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
