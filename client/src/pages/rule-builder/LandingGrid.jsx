import { DeleteOutlined, PlusOutlined, RestOutlined } from "@ant-design/icons";
import { Button, Popconfirm, Skeleton } from "antd";
import { countConditions, decisionKey } from "./shared";
import DocTypeCard from "./DocTypeCard";

export default function LandingGrid({
  rules, schemas, loading, onSelect, onAddRule, onSoftDelete,
  deletedRules, onRestore, onPurge, gridSearch, gridSort, gridView, onEditRule,
}) {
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
              <span className="rb-table-col-name"><PlusOutlined className="u-mr-6" />New Rule</span>
              <span className="rb-table-col-rules"></span>
              <span className="rb-table-col-active"></span>
              <span className="rb-table-col-inactive"></span>
              <span className="rb-table-col-conditions"></span>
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
                  <span className="rb-table-col-conditions u-c-var-text-secondary-888">{totalConds > 0 ? totalConds : ""}</span>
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
                    ) : <span className="u-ui-80"></span>}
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
            <div className="rb-dt-card-new-icon"><PlusOutlined /></div>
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
                <div className="rb-recycle-card-count">{dtRules.length} rule{dtRules.length !== 1 ? "s" : ""}  inactive</div>
                <div className="rb-recycle-card-actions">
                  <Button size="small" icon={<RestOutlined />} onClick={() => onRestore(dt)} className="rb-recycle-restore-btn">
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
                    <Button size="small" danger icon={<DeleteOutlined />} className="rb-recycle-purge-btn">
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
