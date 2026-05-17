import {
  AppstoreOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  FileWordOutlined,
  FilterOutlined,
  FolderAddOutlined,
  FolderOutlined,
  MoreOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  RobotOutlined,
  SearchOutlined,
  TableOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import {
  Breadcrumb,
  Button,
  Card,
  Col,
  Drawer,
  Dropdown,
  Empty,
  Input,
  Layout,
  message,
  Modal,
  Progress,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  TreeSelect,
  Typography,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  bulkDeleteDocuments,
  deleteDocument,
  fetchDocumentFile,
  getDocuments,
  getSchemas,
  postProcessDocument,
} from "../../services/documentService";
import {
  assignDocumentToFolder,
  bulkAssignDocumentsToFolder,
  buildFolderTree,
  createFolder,
  getFolders,
} from "../../services/folderService";
import "./Documents.css";
import ExtractModal from "./ExtractModal";
import FolderTree, { NODE_ALL, NODE_UNCLASSIFIED } from "./FolderTree";
import WorkflowRunModal from "./WorkflowRunModal";
import { DOC_STATUS, getFileTypeConfig } from "../../constants/ui";

const { Title, Text } = Typography;
const { Sider, Content } = Layout;

// ── Move-to-folder modal ──────────────────────────────────────────────────────
function MoveFolderModal({ open, onOk, onCancel, loading, folders }) {
  const [targetFolder, setTargetFolder] = useState(null);

  useEffect(() => { if (open) setTargetFolder(null); }, [open]);

  const treeData = useMemo(() => {
    const tree = buildFolderTree(folders);
    const toAnt = (nodes) =>
      nodes.map((n) => ({
        value: n.id,
        title: n.name,
        children: n.children?.length ? toAnt(n.children) : undefined,
      }));
    return [{ value: null, title: "Root (no folder)" }, ...toAnt(tree)];
  }, [folders]);

  return (
    <Modal
      title="Move to Folder"
      open={open}
      onOk={() => onOk(targetFolder)}
      onCancel={onCancel}
      confirmLoading={loading}
      destroyOnClose
    >
      <TreeSelect
        style={{ width: "100%" }}
        placeholder="Select destination folder"
        treeData={treeData}
        value={targetFolder}
        onChange={setTargetFolder}
        allowClear
        treeDefaultExpandAll
      />
    </Modal>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function Documents() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [searchText, setSearchText]     = useState(() => searchParams.get("q") ?? "");
  const [typeFilter, setTypeFilter]     = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode]         = useState("cards");
  const [selectedRows, setSelectedRows] = useState([]);
  const [documents, setDocuments]       = useState([]);
  const [loading, setLoading]           = useState(false);
  const [schemas, setSchemas]           = useState({});
  const [folders, setFolders]           = useState([]);

  // Folder navigation state
  const [selectedNode, setSelectedNode] = useState({ type: "all" });

  // Modals
  const [extractModal, setExtractModal]     = useState({ open: false, doc: null });
  const [selectedSchema, setSelectedSchema] = useState(null);
  const [wfRunModal, setWfRunModal]         = useState({ open: false, doc: null });
  const [moveModal, setMoveModal]           = useState({ open: false, single: null });
  const [moveLoading, setMoveLoading]       = useState(false);

  // Extract-all drawer
  const [extractDrawer, setExtractDrawer] = useState({
    open: false,
    total: 0,
    done: 0,
    successCount: 0,
    errorCount: 0,
    currentName: "",
    log: [],       // [{ name, status: "ok"|"error" }]
    finished: false,
  });

  const [modal, contextHolder] = Modal.useModal();

  // ── Load data ───────────────────────────────────────────────────────────────
  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const docs = await getDocuments();
      setDocuments(docs);
    } catch {
      message.error("Failed to load documents");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFolders = useCallback(async () => {
    try {
      const flat = await getFolders();
      setFolders(flat);
    } catch (err) {
      console.error("Failed to load folders:", err);
    }
  }, []);

  useEffect(() => { loadDocuments(); }, [loadDocuments]);
  useEffect(() => { loadFolders(); }, [loadFolders]);
  useEffect(() => { getSchemas().then(setSchemas).catch(() => {}); }, []);

  // ── doc-type counts (for FolderTree "By Type" nodes) ───────────────────────
  const docTypeCounts = useMemo(() => {
    const counts = {};
    documents.forEach((d) => {
      if (d.type) counts[d.type] = (counts[d.type] ?? 0) + 1;
    });
    return counts;
  }, [documents]);
  // ── per-folder document counts (for folder count badges) ─────────────────────
  const folderDocCounts = useMemo(() => {
    const counts = {};
    documents.forEach((d) => {
      if (d.folderId) counts[d.folderId] = (counts[d.folderId] ?? 0) + 1;
    });
    return counts;
  }, [documents]);
  // ── Filtered documents (by folder node + search/type/status) ───────────────
  const filteredDocuments = useMemo(() => {
    let base = documents;

    if (selectedNode.type === "unclassified") {
      base = documents.filter((d) => !d.folderId);
    } else if (selectedNode.type === "by-type") {
      base = documents.filter((d) => d.type === selectedNode.docType);
    } else if (selectedNode.type === "folder") {
      const descendants = new Set();
      const queue = [selectedNode.id];
      while (queue.length) {
        const cur = queue.shift();
        descendants.add(cur);
        folders.forEach((f) => { if (f.parent_id === cur) queue.push(f.id); });
      }
      base = documents.filter((d) => descendants.has(d.folderId));
    }

    return base.filter((doc) => {
      const matchesSearch = doc.name.toLowerCase().includes(searchText.toLowerCase());
      const matchesType   = typeFilter === "all"   || doc.type   === typeFilter;
      const matchesStatus = statusFilter === "all" || doc.status === statusFilter;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [documents, selectedNode, folders, searchText, typeFilter, statusFilter]);

  // ── Event handlers ──────────────────────────────────────────────────────────
  const handleOpenExtract = (doc, e) => {
    if (e) e.stopPropagation();
    if (doc.status !== "completed") {
      message.warning("OCR must complete before extraction");
      return;
    }
    setSelectedSchema(null);
    setExtractModal({ open: true, doc });
  };

  const handleExtractAll = async () => {
    const completedDocs = filteredDocuments.filter((doc) => doc.status === "completed");
    if (completedDocs.length === 0) {
      message.warning("No completed documents to extract");
      return;
    }
    modal.confirm({
      title:   "Extract All Documents",
      content: `Extract data from ${completedDocs.length} completed document(s)?`,
      okText:  "Extract All",
      onOk: () => {
        const initialState = {
          open: true,
          total: completedDocs.length,
          done: 0,
          successCount: 0,
          errorCount: 0,
          currentName: completedDocs[0]?.name ?? "",
          log: [],
          finished: false,
        };
        setExtractDrawer(initialState);

        // Run extraction without returning the promise so the modal closes immediately
        (async () => {
          let successCount = 0, errorCount = 0;
          const log = [];

          for (let i = 0; i < completedDocs.length; i++) {
            const doc = completedDocs[i];
            setExtractDrawer((prev) => ({ ...prev, currentName: doc.name }));
            try {
              await postProcessDocument(doc.id, selectedSchema || undefined);
              successCount++;
              log.push({ name: doc.name, status: "ok" });
            } catch {
              errorCount++;
              log.push({ name: doc.name, status: "error" });
            }
            setExtractDrawer((prev) => ({
              ...prev,
              done: i + 1,
              successCount,
              errorCount,
              log: [...log],
            }));
          }

          setExtractDrawer((prev) => ({ ...prev, finished: true, currentName: "" }));
        })();
      },
    });
  };

  const handleOpenRunWorkflow = (doc, e) => {
    if (e) e.stopPropagation();
    if (doc.status !== "completed") {
      message.warning("OCR must complete before running a workflow");
      return;
    }
    setWfRunModal({ open: true, doc });
  };

  const handleDelete = (id) => {
    modal.confirm({
      title:   "Move to Recycle Bin",
      content: "Move this document to the Recycle Bin?",
      okText:  "Move to Trash",
      okType:  "danger",
      onOk: async () => {
        try {
          await deleteDocument(id);
          loadDocuments();
          message.success("Document moved to recycle bin");
        } catch (error) {
          message.error(error.message || "Failed to delete document");
        }
      },
    });
  };

  const handleBulkDelete = () => {
    modal.confirm({
      title:   "Move to Recycle Bin",
      content: `Move ${selectedRows.length} document(s) to the Recycle Bin?`,
      okText:  "Move to Trash",
      okType:  "danger",
      onOk: async () => {
        try {
          await bulkDeleteDocuments(selectedRows);
          setSelectedRows([]);
          loadDocuments();
          message.success("Documents moved to recycle bin");
        } catch (error) {
          message.error(error.message || "Failed to delete documents");
        }
      },
    });
  };

  const handleDownload = async (record) => {
    try {
      const blobUrl = await fetchDocumentFile(record.id);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = record.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      message.success("Download started");
    } catch (err) {
      message.error(err.message || "Failed to download file");
    }
  };

  const handleMoveOk = async (targetFolderId) => {
    setMoveLoading(true);
    try {
      if (moveModal.single) {
        await assignDocumentToFolder(moveModal.single.id, targetFolderId);
        message.success("Document moved");
      } else {
        await bulkAssignDocumentsToFolder(selectedRows, targetFolderId);
        message.success(`${selectedRows.length} document(s) moved`);
        setSelectedRows([]);
      }
      setMoveModal({ open: false, single: null });
      loadDocuments();
    } catch (err) {
      message.error(err.message || "Move failed");
    } finally {
      setMoveLoading(false);
    }
  };

  const handleNewFolder = async () => {
    let inputVal = "";
    modal.confirm({
      title:   "New Folder",
      content: (
        <Input
          placeholder="Folder name"
          maxLength={255}
          onChange={(e) => { inputVal = e.target.value; }}
        />
      ),
      onOk: async () => {
        const trimmed = inputVal.trim();
        if (!trimmed) { message.warning("Folder name is required"); return; }
        const parentId = selectedNode.type === "folder" ? selectedNode.id : null;
        const isDup = folders.some(
          (f) => f.name.toLowerCase() === trimmed.toLowerCase() && (f.parent_id ?? null) === parentId,
        );
        if (isDup) { message.warning(`A folder named "${trimmed}" already exists here.`); return; }
        try {
          await createFolder({ name: trimmed, parent_id: parentId });
          message.success("Folder created");
          loadFolders();
        } catch (err) {
          message.error(err.message || "Failed to create folder");
        }
      },
    });
  };

  const getActionItems = (record) => [
    { key: "view",         icon: <EyeOutlined />,        label: "View",           onClick: () => navigate(`/viewer/${record.id}`) },
    { key: "extract",      icon: <ExperimentOutlined />, label: "Extract Data",   disabled: record.status !== "completed", onClick: () => handleOpenExtract(record) },
    { key: "run_workflow", icon: <PlayCircleOutlined />, label: "Run Workflow",   disabled: record.status !== "completed", onClick: () => handleOpenRunWorkflow(record) },
    { key: "download",     icon: <DownloadOutlined />,   label: "Download",       onClick: () => handleDownload(record) },
    { key: "move",         icon: <FolderOutlined />,     label: "Move to Folder", onClick: () => setMoveModal({ open: true, single: record }) },
    { type: "divider" },
    { key: "delete",       icon: <DeleteOutlined />,     label: "Delete",         danger: true, onClick: () => handleDelete(record.id) },
  ];

  const breadcrumbs = useMemo(() => {
    const items = [{ title: "Documents" }];
    if (selectedNode.type === "all")          items.push({ title: "All" });
    if (selectedNode.type === "unclassified") items.push({ title: "Unclassified" });
    if (selectedNode.type === "by-type")      items.push({ title: "By Type" }, { title: selectedNode.docType?.toUpperCase() });
    if (selectedNode.type === "folder") {
      const chain = [];
      let cur = folders.find((f) => f.id === selectedNode.id);
      while (cur) {
        chain.unshift({ title: cur.name });
        cur = folders.find((f) => f.id === cur.parent_id);
      }
      items.push(...chain);
    }
    return items;
  }, [selectedNode, folders]);

  const columns = [
    {
      title: "Name", dataIndex: "name", key: "name",
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (text, record) => (
        <Space>
          {getFileTypeConfig(record.type).icon}
          <Text strong className="u-cursor-pointer" onClick={() => navigate(`/viewer/${record.id}`)}>{text}</Text>
        </Space>
      ),
    },
    { title: "Type",     dataIndex: "type",     key: "type",     width: 100, render: (type)   => <Tag>{type.toUpperCase()}</Tag> },
    { title: "Size",     dataIndex: "size",     key: "size",     width: 100, sorter: (a, b) => a.sizeBytes - b.sizeBytes, render: (size) => <Text type="secondary">{size}</Text> },
    { title: "Status",   dataIndex: "status",   key: "status",   width: 120, render: (status) => <Tag color={DOC_STATUS[status]?.color ?? "default"}>{status.charAt(0).toUpperCase() + status.slice(1)}</Tag> },
    { title: "Model",    dataIndex: "extractionModel", key: "extractionModel", width: 160, render: (model) => model ? <Tag icon={<RobotOutlined />} color="purple">{model}</Tag> : <Text type="secondary" style={{ fontSize: 12 }}>—</Text> },
    { title: "Uploaded", dataIndex: "uploadedAt", key: "uploadedAt", width: 150, sorter: (a, b) => new Date(a.uploadedAt) - new Date(b.uploadedAt), render: (date) => <Tooltip title={new Date(date).toLocaleString()}><Text type="secondary">{new Date(date).toLocaleDateString()}</Text></Tooltip> },
    { title: "Action",   key: "action", width: 80, render: (_, record) => <Dropdown menu={{ items: getActionItems(record) }} trigger={["click"]}><Button type="text" icon={<MoreOutlined />} /></Dropdown> },
  ];

  const rowSelection = { selectedRowKeys: selectedRows, onChange: setSelectedRows };
  const uniqueTypes  = [...new Set(documents.map((d) => d.type))];

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {contextHolder}

      <div className="page-header-row" style={{ marginBottom: 12 }}>
        <Title level={3} className="u-m-0">Documents</Title>
        <Space>
          <Button icon={<BarChartOutlined />} onClick={() => navigate("/accuracy")}>ML Accuracy</Button>
          <Button icon={<ReloadOutlined />} onClick={() => { loadDocuments(); loadFolders(); }} loading={loading}>Refresh</Button>
          {filteredDocuments.filter((d) => d.status === "completed").length > 0 && (
            <Button icon={<ExperimentOutlined />} onClick={handleExtractAll}>Extract All</Button>
          )}
          {selectedRows.length > 0 && (
            <>
              <Button onClick={() => setMoveModal({ open: true, single: null })}>Move Selected ({selectedRows.length})</Button>
              <Button danger onClick={handleBulkDelete}>Delete Selected ({selectedRows.length})</Button>
            </>
          )}
          <Button type="primary" onClick={() => navigate("/upload")}>Upload New</Button>
        </Space>
      </div>

      <Layout style={{ flex: 1, minHeight: 0, background: "transparent", gap: 12 }}>
        <Sider
          width={240}
          className="documents-page-sider"
        >
          <FolderTree
            selectedNode={selectedNode}
            onSelectNode={setSelectedNode}
            docTypeCounts={docTypeCounts}
            folderDocCounts={folderDocCounts}
            folders={folders}
            onFoldersChange={loadFolders}
            onDocumentsChange={loadDocuments}
          />
        </Sider>

        <Content style={{ minWidth: 0 }}>
          <Card bodyStyle={{ padding: "12px 16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <Breadcrumb items={breadcrumbs} style={{ fontSize: 13 }} />
              <Space>
                {selectedNode.type === "folder" && (
                  <>
                    <Button size="small" icon={<FolderAddOutlined />} onClick={handleNewFolder}>New Sub-folder</Button>
                    <Button size="small" icon={<ExperimentOutlined />} disabled={filteredDocuments.filter((d) => d.status === "completed").length === 0} onClick={handleExtractAll}>Extract All Here</Button>
                  </>
                )}
              </Space>
            </div>

            <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
              <Col xs={24} sm={12} md={8}>
                <Input placeholder="Search documents..." prefix={<SearchOutlined />} value={searchText} onChange={(e) => setSearchText(e.target.value)} allowClear />
              </Col>
              <Col xs={12} sm={6} md={4}>
                <Select className="u-w-100pct" value={typeFilter} onChange={setTypeFilter} suffixIcon={<FilterOutlined />}>
                  <Select.Option value="all">All Types</Select.Option>
                  {uniqueTypes.map((type) => <Select.Option key={type} value={type}>{type.toUpperCase()}</Select.Option>)}
                </Select>
              </Col>
              <Col xs={12} sm={6} md={4}>
                <Select className="u-w-100pct" value={statusFilter} onChange={setStatusFilter}>
                  <Select.Option value="all">All Status</Select.Option>
                  <Select.Option value="completed">Completed</Select.Option>
                  <Select.Option value="processing">Processing</Select.Option>
                  <Select.Option value="pending">Pending</Select.Option>
                  <Select.Option value="failed">Failed</Select.Option>
                </Select>
              </Col>
              <Col xs={24} sm={24} md={8} className="u-ui-68">
                <Segmented
                  options={[
                    { value: "table", icon: <TableOutlined />,         title: "Table View" },
                    { value: "cards", icon: <AppstoreOutlined />,      title: "Card View" },
                    { value: "list",  icon: <UnorderedListOutlined />, title: "List View" },
                  ]}
                  value={viewMode}
                  onChange={setViewMode}
                />
              </Col>
            </Row>

            {viewMode === "table" && (
              <Table
                className="document-table"
                dataSource={filteredDocuments}
                columns={columns}
                rowKey="id"
                rowSelection={rowSelection}
                loading={loading}
                pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} documents` }}
                onRow={(record) => ({ onDoubleClick: () => navigate(`/viewer/${record.id}`) })}
                locale={{ emptyText: <Empty description="No documents match your filters" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
              />
            )}

            {viewMode === "cards" && (
              <Row gutter={[16, 16]}>
                {filteredDocuments.length === 0 ? (
                  <Col span={24}><Empty description="No documents match your filters" image={Empty.PRESENTED_IMAGE_SIMPLE} /></Col>
                ) : (
                  filteredDocuments.map((doc) => {
                    const isImage    = ["png", "jpg", "jpeg", "gif", "webp"].includes(doc.type);
                    const hasPreview = isImage && doc.preview;
                    return (
                      <Col xs={24} sm={12} md={8} lg={6} xl={4} key={doc.id}>
                        <div
                          className={`doc-card doc-card--${doc.type} doc-card--status-${doc.status}`}
                          onClick={() => navigate(`/viewer/${doc.id}`)}
                        >
                          <div className="doc-card__cover">
                            {hasPreview ? (
                              <img src={doc.preview} alt={doc.name} className="doc-card__preview-img" onError={(e) => { e.target.style.display = "none"; e.target.nextSibling.style.display = "flex"; }} />
                            ) : null}
                            <div className="doc-card__cover-icon" style={{ display: hasPreview ? "none" : "flex" }}>
                              {getFileTypeConfig(doc.type).icon}
                            </div>
                            <div className={`doc-card__status-badge doc-card__status-badge--${doc.status}`}>
                              {doc.status === "completed"  && <CheckCircleOutlined />}
                              {doc.status === "processing" && <Spin size="small" indicator={<ReloadOutlined spin style={{ fontSize: 10 }} />} />}
                              {doc.status === "pending"    && <ClockCircleOutlined />}
                              {doc.status === "failed"     && <CloseCircleOutlined />}
                              <span>{doc.status}</span>
                            </div>
                            <div className={`doc-card__type-pill doc-card__type-pill--${doc.type}`}>{doc.type.toUpperCase()}</div>
                            <div className="doc-card__overlay" onClick={(e) => e.stopPropagation()}>
                              <Tooltip title="Open viewer"><button className="doc-card__overlay-btn doc-card__overlay-btn--blue" onClick={(e) => { e.stopPropagation(); navigate(`/viewer/${doc.id}`); }}><EyeOutlined /></button></Tooltip>
                              <Tooltip title={doc.status === "completed" ? "Extract Data" : "OCR not complete"}><button className="doc-card__overlay-btn doc-card__overlay-btn--cyan" disabled={doc.status !== "completed"} onClick={(e) => { e.stopPropagation(); handleOpenExtract(doc, e); }}><ExperimentOutlined /></button></Tooltip>
                              <Tooltip title={doc.status === "completed" ? "Run Workflow" : "OCR not complete"}><button className="doc-card__overlay-btn doc-card__overlay-btn--purple" disabled={doc.status !== "completed"} onClick={(e) => { e.stopPropagation(); handleOpenRunWorkflow(doc, e); }}><PlayCircleOutlined /></button></Tooltip>
                              <Tooltip title="Move to folder"><button className="doc-card__overlay-btn doc-card__overlay-btn--green" onClick={(e) => { e.stopPropagation(); setMoveModal({ open: true, single: doc }); }}><FolderOutlined /></button></Tooltip>
                              <Tooltip title="Download"><button className="doc-card__overlay-btn doc-card__overlay-btn--green" onClick={(e) => { e.stopPropagation(); handleDownload(doc); }}><DownloadOutlined /></button></Tooltip>
                              <Tooltip title="Delete"><button className="doc-card__overlay-btn doc-card__overlay-btn--red" onClick={(e) => { e.stopPropagation(); handleDelete(doc.id); }}><DeleteOutlined /></button></Tooltip>
                            </div>
                          </div>
                          <div className="doc-card__body">
                            <Tooltip title={doc.name} mouseEnterDelay={0.5}>
                              <div className="doc-card__name">{doc.name}</div>
                            </Tooltip>
                            <div className="doc-card__meta">
                              <span className="doc-card__meta-size">{doc.size}</span>
                              <span className="doc-card__meta-dot">·</span>
                              <span className="doc-card__meta-date">{new Date(doc.uploadedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
                            </div>
                            {doc.extractionModel && (
                              <div style={{ marginTop: 4 }}>
                                <Tag icon={<RobotOutlined />} color="purple" style={{ fontSize: 11 }}>{doc.extractionModel}</Tag>
                              </div>
                            )}
                          </div>
                        </div>
                      </Col>
                    );
                  })
                )}
              </Row>
            )}

            {viewMode === "list" && (
              <div className="document-list">
                {filteredDocuments.length === 0 ? (
                  <Empty description="No documents match your filters" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                ) : (
                  filteredDocuments.map((doc) => (
                    <Card key={doc.id} size="small" hoverable className="u-mb-8" onClick={() => navigate(`/viewer/${doc.id}`)}>
                      <div className="u-app-header">
                        <div className="u-ui-63">
                          {doc.preview && ["png", "jpg", "jpeg", "gif", "webp"].includes(doc.type) ? (
                            <img src={doc.preview} alt={doc.name} className="u-ui-62" onError={(e) => { e.target.style.display = "none"; e.target.parentElement.innerHTML = `<span style="font-size:24px">${doc.type === "pdf" ? "📄" : "📁"}</span>`; }} />
                          ) : (
                            <span className="u-fs-28">{getFileTypeConfig(doc.type).icon}</span>
                          )}
                        </div>
                        <div className="u-ui-61">
                          <Text strong ellipsis className="u-ui-60">{doc.name}</Text>
                          <Space size={16}>
                            <Text type="secondary" className="u-fs-12">{doc.type.toUpperCase()}</Text>
                            <Text type="secondary" className="u-fs-12">{doc.size}</Text>
                            <Text type="secondary" className="u-fs-12">{new Date(doc.uploadedAt).toLocaleDateString()}</Text>
                            <Tag color={DOC_STATUS[doc.status]?.color ?? "default"} className="u-m-0">{doc.status}</Tag>
                            {doc.extractionModel && <Tag icon={<RobotOutlined />} color="purple" className="u-m-0">{doc.extractionModel}</Tag>}
                          </Space>
                        </div>
                        <Space size={8}>
                          <Tooltip title="View"><Button type="text" icon={<EyeOutlined />} onClick={(e) => { e.stopPropagation(); navigate(`/viewer/${doc.id}`); }} /></Tooltip>
                          <Tooltip title={doc.status === "completed" ? "Extract Data" : "OCR not complete"}><Button type="text" icon={<ExperimentOutlined />} disabled={doc.status !== "completed"} onClick={(e) => handleOpenExtract(doc, e)} /></Tooltip>
                          <Tooltip title={doc.status === "completed" ? "Run Workflow" : "OCR not complete"}><Button type="text" icon={<PlayCircleOutlined />} disabled={doc.status !== "completed"} onClick={(e) => handleOpenRunWorkflow(doc, e)} /></Tooltip>
                          <Tooltip title="Move to folder"><Button type="text" icon={<FolderOutlined />} onClick={(e) => { e.stopPropagation(); setMoveModal({ open: true, single: doc }); }} /></Tooltip>
                          <Tooltip title="Download"><Button type="text" icon={<DownloadOutlined />} onClick={(e) => { e.stopPropagation(); handleDownload(doc); }} /></Tooltip>
                          <Tooltip title="Delete"><Button type="text" danger icon={<DeleteOutlined />} onClick={(e) => { e.stopPropagation(); handleDelete(doc.id); }} /></Tooltip>
                        </Space>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            )}
          </Card>
        </Content>
      </Layout>

      <ExtractModal
        open={extractModal.open}
        doc={extractModal.doc}
        schemas={schemas}
        selectedSchema={selectedSchema}
        onSchemaChange={setSelectedSchema}
        onClose={() => setExtractModal({ open: false, doc: null })}
      />
      <WorkflowRunModal
        open={wfRunModal.open}
        doc={wfRunModal.doc}
        onClose={() => setWfRunModal({ open: false, doc: null })}
      />
      <MoveFolderModal
        open={moveModal.open}
        onOk={handleMoveOk}
        onCancel={() => setMoveModal({ open: false, single: null })}
        loading={moveLoading}
        folders={folders}
      />

      {/* ── Extract-All Progress Drawer ── */}
      <Drawer
        title={
          <Space>
            <ExperimentOutlined />
            <span>Extracting Documents</span>
            {extractDrawer.finished && (
              <Tag color={extractDrawer.errorCount === 0 ? "success" : "warning"}>
                {extractDrawer.errorCount === 0 ? "Done" : "Finished with errors"}
              </Tag>
            )}
          </Space>
        }
        open={extractDrawer.open}
        onClose={() => setExtractDrawer((prev) => ({ ...prev, open: false }))}
        width={400}
        maskClosable={extractDrawer.finished}
        closable={extractDrawer.finished}
        extra={
          extractDrawer.finished && (
            <Button size="small" onClick={() => setExtractDrawer((prev) => ({ ...prev, open: false }))}>
              Close
            </Button>
          )
        }
      >
        <Space direction="vertical" style={{ width: "100%" }} size={16}>
          {/* Overall progress */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <Text strong>{extractDrawer.done} / {extractDrawer.total} documents</Text>
              {!extractDrawer.finished && extractDrawer.currentName && (
                <Text type="secondary" style={{ fontSize: 12, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {extractDrawer.currentName}
                </Text>
              )}
            </div>
            <Progress
              percent={extractDrawer.total > 0 ? Math.round((extractDrawer.done / extractDrawer.total) * 100) : 0}
              status={
                extractDrawer.finished
                  ? extractDrawer.errorCount === 0 ? "success" : "exception"
                  : "active"
              }
              strokeColor={extractDrawer.errorCount > 0 && extractDrawer.finished ? undefined : "#52c41a"}
            />
          </div>

          {/* Summary when done */}
          {extractDrawer.finished && (
            <Space>
              {extractDrawer.successCount > 0 && (
                <Tag color="success" icon={<CheckCircleOutlined />}>
                  {extractDrawer.successCount} succeeded
                </Tag>
              )}
              {extractDrawer.errorCount > 0 && (
                <Tag color="error" icon={<CloseCircleOutlined />}>
                  {extractDrawer.errorCount} failed
                </Tag>
              )}
            </Space>
          )}

          {/* Per-document log */}
          {extractDrawer.log.length > 0 && (
            <div style={{ maxHeight: 400, overflowY: "auto" }}>
              {extractDrawer.log.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 0",
                    borderBottom: "1px solid var(--ant-color-border, #f0f0f0)",
                    fontSize: 13,
                  }}
                >
                  {item.status === "ok" ? (
                    <CheckCircleOutlined style={{ color: "#52c41a", flexShrink: 0 }} />
                  ) : (
                    <CloseCircleOutlined style={{ color: "#ff4d4f", flexShrink: 0 }} />
                  )}
                  <Text
                    style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}
                    title={item.name}
                    type={item.status === "error" ? "danger" : undefined}
                  >
                    {item.name}
                  </Text>
                </div>
              ))}
            </div>
          )}

          {/* Spinner while running */}
          {!extractDrawer.finished && (
            <div style={{ textAlign: "center", paddingTop: 8 }}>
              <Spin size="small" />
              <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                Please keep this panel open while extraction runs…
              </Text>
            </div>
          )}
        </Space>
      </Drawer>
    </div>
  );
}
