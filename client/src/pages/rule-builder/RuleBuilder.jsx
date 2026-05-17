import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Drawer,
  Input,
  message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  AppstoreOutlined,
  BarsOutlined,
  CheckCircleFilled,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SortAscendingOutlined,
  TableOutlined,
  ThunderboltFilled,
  ThunderboltOutlined,
} from "@ant-design/icons";

import {
  deleteRule,
  getDeletedRules,
  getRules,
  getSchemas,
  purgeDocType,
  restoreDocType,
  seedGuidelines,
  softDeleteDocType,
  toggleRule,
} from "../../services/documentService";
import { RULES } from "../../constants/labels.js";
import "./RuleBuilder.css";
import { DECISIONS, DecisionBadge, accentColor, countConditions, renderCondNode } from "./shared";
import LandingGrid from "./LandingGrid";
import RuleEditor from "./RuleEditor";

const { Title } = Typography;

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
        <div className="u-ui-77">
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
      render: (t) => <Tag className="u-m-0">{t}</Tag>,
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
      render: (p) => <span className="u-ui-81">P{p}</span>,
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
        return <span className="u-ui-80">{n} condition{n !== 1 ? "s" : ""}</span>;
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
            <div className="rb-stats-row u-mt-3">
              <span className="rb-stat-chip total">{rules.length} rule{rules.length !== 1 ? "s" : ""}</span>
              <span className="rb-stat-chip active">
                <CheckCircleFilled className="u-fs-10" />{rules.filter(r => r.is_active).length} active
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
              prefix={<SearchOutlined className="u-c-var-text-secondary-aaa" />}
              placeholder="Search types"
              value={gridSearch}
              onChange={(e) => setGridSearch(e.target.value)}
              allowClear
              className="u-w-180"
              size="small"
            />
            <Select
              value={gridSort}
              onChange={setGridSort}
              suffixIcon={<SortAscendingOutlined />}
              popupMatchSelectWidth={false}
              size="small"
              className="u-w-150"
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
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="u-shrink-0">
              <path d="M9 2L4 7L9 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Rule Sets
          </button>
          <span className="rb-breadcrumb-sep"></span>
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
                prefix={<SearchOutlined className="u-c-var-text-secondary-aaa" />}
                placeholder={`Search in ${tableTitle}`}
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
                    <ThunderboltOutlined className="u-rb-table-empty" />
                    <div className="u-ui-79">No rules for {tableTitle}</div>
                    <div className="u-ui-78">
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
          <div className="u-ui-77">
            <span className="u-ui-76">
              {editingRule ? <EditOutlined /> : <PlusOutlined />}
            </span>
            <span>{editingRule ? "Edit rule" : "Create new rule"}</span>
            {(editingRule?.document_type || drawerDocType) && (
              <Tag className="u-ui-75">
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
        <div className="u-p-0-24px-24px">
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
