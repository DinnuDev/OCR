import {
  AppstoreOutlined,
  ApartmentOutlined,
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
  MoreOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  TableOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Dropdown,
  Empty,
  Input,
  message,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  bulkDeleteDocuments,
  deleteDocument,
  executeWorkflow,
  fetchDocumentFile,
  getDocuments,
  getOCR,
  getSchemas,
  getWorkflows,
  postProcessDocument,
} from "../../services/documentService";
import "./Documents.css";

const { Title, Text } = Typography;

const fmtSchema = (s) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

import { DOC_STATUS, getFileTypeConfig } from "../../constants/ui";

export default function Documents() {
  const navigate = useNavigate();
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("cards"); 
  const [selectedRows, setSelectedRows] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [schemas, setSchemas] = useState({});

  const [extractModal, setExtractModal] = useState({ open: false, doc: null });
  const [selectedSchema, setSelectedSchema] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [extractResult, setExtractResult] = useState(null);
  const [extractError, setExtractError] = useState(null);

  // ── Workflow execution on document ────────────────────────────────────────
  const [wfRunModal, setWfRunModal]           = useState({ open: false, doc: null });
  const [wfRunWorkflows, setWfRunWorkflows]   = useState([]);
  const [wfRunWfLoading, setWfRunWfLoading]   = useState(false);
  const [wfRunWorkflowId, setWfRunWorkflowId] = useState(null);
  const [wfRunInput, setWfRunInput]           = useState("{}");
  const [wfRunRunning, setWfRunRunning]       = useState(false);
  const [wfRunResult, setWfRunResult]         = useState(null);
  const [wfRunDocLoading, setWfRunDocLoading] = useState(false);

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

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    getSchemas().then(setSchemas).catch(() => {});
  }, []);

  const handleOpenExtract = (doc, e) => {
    if (e) e.stopPropagation();
    if (doc.status !== "completed") {
      message.warning("OCR must complete before extraction");
      return;
    }
    setExtractModal({ open: true, doc });
    setSelectedSchema(null);
    setExtractResult(null);
    setExtractError(null);
  };

  const handleRunExtract = async () => {
    if (!extractModal.doc) return;
    setExtracting(true);
    setExtractResult(null);
    setExtractError(null);
    try {
      const result = await postProcessDocument(
        extractModal.doc.id,
        selectedSchema || undefined
      );
      setExtractResult(result);
    } catch (e) {
      setExtractError(e.message);
    } finally {
      setExtracting(false);
    }
  };

  const handleExtractAll = async () => {
    const completedDocs = filteredDocuments.filter(doc => doc.status === "completed");
    if (completedDocs.length === 0) {
      message.warning("No completed documents to extract");
      return;
    }

    Modal.confirm({
      title: "Extract All Documents",
      content: `Extract data from ${completedDocs.length} completed document(s)?`,
      okText: "Extract All",
      onOk: async () => {
        const hide = message.loading(`Extracting 0/${completedDocs.length} documents...`, 0);
        let successCount = 0;
        let errorCount = 0;

        for (let i = 0; i < completedDocs.length; i++) {
          try {
            await postProcessDocument(completedDocs[i].id, selectedSchema || undefined);
            successCount++;
            hide();
            message.loading(`Extracting ${i + 1}/${completedDocs.length} documents...`, 0);
          } catch (e) {
            errorCount++;
          }
        }

        hide();
        if (errorCount === 0) {
          message.success(`Successfully extracted data from ${successCount} document(s)`);
        } else {
          message.warning(`Extracted ${successCount} document(s), ${errorCount} failed`);
        }
      },
    });
  };

  const handleOpenRunWorkflow = async (doc, e) => {
    if (e) e.stopPropagation();
    if (doc.status !== "completed") {
      message.warning("OCR must complete before running a workflow");
      return;
    }
    setWfRunModal({ open: true, doc });
    setWfRunWorkflowId(null);
    setWfRunInput("{}");
    setWfRunResult(null);
    // Load active workflows
    setWfRunWfLoading(true);
    try {
      const wfs = await getWorkflows();
      setWfRunWorkflows(wfs.filter((w) => w.is_active));
    } catch { message.error("Failed to load workflows"); }
    finally { setWfRunWfLoading(false); }
    // Auto-load extracted fields from document
    setWfRunDocLoading(true);
    try {
      try {
        const pp = await postProcessDocument(doc.id);
        const fields = pp.extracted_fields || pp.fields || {};
        setWfRunInput(JSON.stringify(Object.keys(fields).length ? fields : pp, null, 2));
      } catch {
        const ocr = await getOCR(doc.id);
        setWfRunInput(JSON.stringify({ text: ocr.data?.text || "" }, null, 2));
      }
    } catch { message.error("Failed to load document data"); }
    finally { setWfRunDocLoading(false); }
  };

  const handleRunWorkflow = async () => {
    if (!wfRunWorkflowId || !wfRunModal.doc) return;
    let data = {};
    try { data = JSON.parse(wfRunInput); }
    catch { message.error("Invalid JSON in input data"); return; }
    setWfRunRunning(true);
    setWfRunResult(null);
    try {
      const result = await executeWorkflow({ workflow_id: wfRunWorkflowId, data });
      setWfRunResult(result);
    } catch (err) {
      message.error("Execution failed: " + err.message);
    } finally {
      setWfRunRunning(false);
    }
  };

  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      const matchesSearch = doc.name
        .toLowerCase()
        .includes(searchText.toLowerCase());
      const matchesType = typeFilter === "all" || doc.type === typeFilter;
      const matchesStatus =
        statusFilter === "all" || doc.status === statusFilter;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [documents, searchText, typeFilter, statusFilter]);

  const handleDelete = (id) => {
    Modal.confirm({
      title: "Delete Document",
      content:
        "Are you sure you want to delete this document? This action cannot be undone.",
      okText: "Delete",
      okType: "danger",
      onOk: async () => {
        try {
          await deleteDocument(id);
          loadDocuments();
          message.success("Document deleted successfully");
        } catch (error) {
          message.error(error.message || "Failed to delete document");
        }
      },
    });
  };

  const handleBulkDelete = () => {
    Modal.confirm({
      title: "Delete Selected Documents",
      content: `Are you sure you want to delete ${selectedRows.length} documents?`,
      okText: "Delete",
      okType: "danger",
      onOk: async () => {
        try {
          await bulkDeleteDocuments(selectedRows);
          setSelectedRows([]);
          loadDocuments();
          message.success("Documents deleted successfully");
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

  const getActionItems = (record) => [
    {
      key: "view",
      icon: <EyeOutlined />,
      label: "View",
      onClick: () => navigate(`/viewer/${record.id}`),
    },
    {
      key: "extract",
      icon: <ExperimentOutlined />,
      label: "Extract Data",
      disabled: record.status !== "completed",
      onClick: () => handleOpenExtract(record),
    },
    {
      key: "run_workflow",
      icon: <PlayCircleOutlined />,
      label: "Run Workflow",
      disabled: record.status !== "completed",
      onClick: () => handleOpenRunWorkflow(record),
    },
    {
      key: "download",
      icon: <DownloadOutlined />,
      label: "Download",
      onClick: () => handleDownload(record),
    },
    { type: "divider" },
    {
      key: "delete",
      icon: <DeleteOutlined />,
      label: "Delete",
      danger: true,
      onClick: () => handleDelete(record.id),
    },
  ];

  const columns = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (text, record) => (
        <Space>
          {getFileTypeConfig(record.type).icon}
          <Text
            strong
            className="u-cursor-pointer"
            onClick={() => navigate(`/viewer/${record.id}`)}
          >
            {text}
          </Text>
        </Space>
      ),
    },
    {
      title: "Type",
      dataIndex: "type",
      key: "type",
      width: 100,
      render: (type) => <Tag>{type.toUpperCase()}</Tag>,
    },
    {
      title: "Size",
      dataIndex: "size",
      key: "size",
      width: 100,
      sorter: (a, b) => a.sizeBytes - b.sizeBytes,
      render: (size) => <Text type="secondary">{size}</Text>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 120,
      render: (status) => (
        <Tag color={DOC_STATUS[status]?.color ?? "default"}>
          {status.charAt(0).toUpperCase() + status.slice(1)}
        </Tag>
      ),
    },
    {
      title: "Uploaded",
      dataIndex: "uploadedAt",
      key: "uploadedAt",
      width: 150,
      sorter: (a, b) => new Date(a.uploadedAt) - new Date(b.uploadedAt),
      render: (date) => (
        <Tooltip title={new Date(date).toLocaleString()}>
          <Text type="secondary">{new Date(date).toLocaleDateString()}</Text>
        </Tooltip>
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 80,
      render: (_, record) => (
        <Dropdown menu={{ items: getActionItems(record) }} trigger={["click"]}>
          <Button type="text" icon={<MoreOutlined />} />
        </Dropdown>
      ),
    },
  ];

  const rowSelection = {
    selectedRowKeys: selectedRows,
    onChange: setSelectedRows,
  };

  const uniqueTypes = [...new Set(documents.map((d) => d.type))];

  if (documents.length === 0 && !loading) {
    return (
      <div>
        <div className="page-header-row">
          <Title level={3} className="u-m-0">
            Documents
          </Title>
          <Button type="primary" onClick={() => navigate("/upload")}>
            Upload New
          </Button>
        </div>
        <Card>
          <Empty
            description="No documents yet"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          >
            <Button type="primary" onClick={() => navigate("/upload")}>
              Upload Your First Document
            </Button>
          </Empty>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header-row">
        <Title level={3} className="u-m-0">
          Documents
        </Title>
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={loadDocuments}
            loading={loading}
          >
            Refresh
          </Button>
          {filteredDocuments.filter(doc => doc.status === "completed").length > 0 && (
            <Button
              icon={<ExperimentOutlined />}
              onClick={handleExtractAll}
              type="default"
            >
              Extract All
            </Button>
          )}
          {selectedRows.length > 0 && (
            <Button danger onClick={handleBulkDelete}>
              Delete Selected ({selectedRows.length})
            </Button>
          )}
          <Button type="primary" onClick={() => navigate("/upload")}>
            Upload New
          </Button>
        </Space>
      </div>

      <Card>
        <Row gutter={[16, 16]} className="u-mb-16">
          <Col xs={24} sm={12} md={8}>
            <Input
              placeholder="Search documents..."
              prefix={<SearchOutlined />}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              allowClear
            />
          </Col>
          <Col xs={12} sm={6} md={4}>
            <Select
              className="u-w-100pct"
              value={typeFilter}
              onChange={setTypeFilter}
              placeholder="Type"
              suffixIcon={<FilterOutlined />}
            >
              <Select.Option value="all">All Types</Select.Option>
              {uniqueTypes.map((type) => (
                <Select.Option key={type} value={type}>
                  {type.toUpperCase()}
                </Select.Option>
              ))}
            </Select>
          </Col>
          <Col xs={12} sm={6} md={4}>
            <Select
              className="u-w-100pct"
              value={statusFilter}
              onChange={setStatusFilter}
              placeholder="Status"
            >
              <Select.Option value="all">All Status</Select.Option>
              <Select.Option value="completed">Completed</Select.Option>
              <Select.Option value="processing">Processing</Select.Option>
              <Select.Option value="pending">Pending</Select.Option>
              <Select.Option value="failed">Failed</Select.Option>
            </Select>
          </Col>
          <Col
            xs={24}
            sm={24}
            md={8}
            className="u-ui-68"
          >
            <Segmented
              options={[
                {
                  value: "table",
                  icon: <TableOutlined />,
                  title: "Table View",
                },
                {
                  value: "cards",
                  icon: <AppstoreOutlined />,
                  title: "Card View",
                },
                {
                  value: "list",
                  icon: <UnorderedListOutlined />,
                  title: "List View",
                },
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
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              showTotal: (total, range) =>
                `${range[0]}-${range[1]} of ${total} documents`,
            }}
            onRow={(record) => ({
              onDoubleClick: () => navigate(`/viewer/${record.id}`),
            })}
          />
        )}

        {viewMode === "cards" && (
          <Row gutter={[16, 16]}>
            {filteredDocuments.length === 0 ? (
              <Col span={24}>
                <Empty description="No documents match your filters" />
              </Col>
            ) : (
              filteredDocuments.map((doc) => {
                const isImage = ["png", "jpg", "jpeg", "gif", "webp"].includes(doc.type);
                const hasPreview = isImage && doc.preview;
                return (
                  <Col xs={24} sm={12} md={8} lg={6} xl={4} key={doc.id}>
                    <div
                      className={`doc-card doc-card--${doc.type} doc-card--status-${doc.status}`}
                      onClick={() => navigate(`/viewer/${doc.id}`)}
                    >
                      {/* ── Cover ── */}
                      <div className="doc-card__cover">
                        {hasPreview ? (
                          <img
                            src={doc.preview}
                            alt={doc.name}
                            className="doc-card__preview-img"
                            onError={(e) => {
                              e.target.style.display = "none";
                              e.target.nextSibling.style.display = "flex";
                            }}
                          />
                        ) : null}
                        <div
                          className="doc-card__cover-icon"
                          style={{ display: hasPreview ? "none" : "flex" }}
                        >
                          {getFileTypeConfig(doc.type).icon}
                        </div>

                        {/* Status badge */}
                        <div className={`doc-card__status-badge doc-card__status-badge--${doc.status}`}>
                          {doc.status === "completed" && <CheckCircleOutlined />}
                          {doc.status === "processing" && <Spin size="small" indicator={<ReloadOutlined spin style={{ fontSize: 10 }} />} />}
                          {doc.status === "pending" && <ClockCircleOutlined />}
                          {doc.status === "failed" && <CloseCircleOutlined />}
                          <span>{doc.status}</span>
                        </div>

                        {/* Type pill */}
                        <div className={`doc-card__type-pill doc-card__type-pill--${doc.type}`}>
                          {doc.type.toUpperCase()}
                        </div>

                        {/* Hover overlay */}
                        <div
                          className="doc-card__overlay"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Tooltip title="Open viewer">
                            <button className="doc-card__overlay-btn doc-card__overlay-btn--blue" onClick={(e) => { e.stopPropagation(); navigate(`/viewer/${doc.id}`); }}>
                              <EyeOutlined />
                            </button>
                          </Tooltip>
                          <Tooltip title={doc.status === "completed" ? "Extract Data" : "OCR not complete"}>
                            <button
                              className="doc-card__overlay-btn doc-card__overlay-btn--cyan"
                              disabled={doc.status !== "completed"}
                              onClick={(e) => { e.stopPropagation(); handleOpenExtract(doc, e); }}
                            >
                              <ExperimentOutlined />
                            </button>
                          </Tooltip>
                          <Tooltip title={doc.status === "completed" ? "Run Workflow" : "OCR not complete"}>
                            <button
                              className="doc-card__overlay-btn doc-card__overlay-btn--purple"
                              disabled={doc.status !== "completed"}
                              onClick={(e) => { e.stopPropagation(); handleOpenRunWorkflow(doc, e); }}
                            >
                              <PlayCircleOutlined />
                            </button>
                          </Tooltip>
                          <Tooltip title="Download">
                            <button className="doc-card__overlay-btn doc-card__overlay-btn--green" onClick={(e) => { e.stopPropagation(); handleDownload(doc); }}>
                              <DownloadOutlined />
                            </button>
                          </Tooltip>
                          <Tooltip title="Delete">
                            <button
                              className="doc-card__overlay-btn doc-card__overlay-btn--red"
                              onClick={(e) => { e.stopPropagation(); handleDelete(doc.id); }}
                            >
                              <DeleteOutlined />
                            </button>
                          </Tooltip>
                        </div>
                      </div>

                      {/* ── Body ── */}
                      <div className="doc-card__body">
                        <Tooltip title={doc.name} mouseEnterDelay={0.5}>
                          <div className="doc-card__name">{doc.name}</div>
                        </Tooltip>
                        <div className="doc-card__meta">
                          <span className="doc-card__meta-size">{doc.size}</span>
                          <span className="doc-card__meta-dot">·</span>
                          <span className="doc-card__meta-date">
                            {new Date(doc.uploadedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                          </span>
                        </div>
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
              <Empty description="No documents match your filters" />
            ) : (
              filteredDocuments.map((doc) => (
                <Card
                  key={doc.id}
                  size="small"
                  hoverable
                  className="u-mb-8"
                  onClick={() => navigate(`/viewer/${doc.id}`)}
                >
                  <div
                    className="u-app-header"
                  >

                    <div
                      className="u-ui-63"
                    >
                      {doc.preview &&
                      ["png", "jpg", "jpeg", "gif", "webp"].includes(
                        doc.type,
                      ) ? (
                        <img
                          src={doc.preview}
                          alt={doc.name}
                          className="u-ui-62"
                          onError={(e) => {
                            e.target.style.display = "none";
                            e.target.parentElement.innerHTML = `<span style="font-size: 24px">${doc.type === "pdf" ? "📄" : "📁"}</span>`;
                          }}
                        />
                      ) : (
                        <span className="u-fs-28">
                          {getFileTypeConfig(doc.type).icon}
                        </span>
                      )}
                    </div>

                    <div className="u-ui-61">
                      <Text
                        strong
                        ellipsis
                        className="u-ui-60"
                      >
                        {doc.name}
                      </Text>
                      <Space size={16}>
                        <Text type="secondary" className="u-fs-12">
                          {doc.type.toUpperCase()}
                        </Text>
                        <Text type="secondary" className="u-fs-12">
                          {doc.size}
                        </Text>
                        <Text type="secondary" className="u-fs-12">
                          {new Date(doc.uploadedAt).toLocaleDateString()}
                        </Text>
                        <Tag
                          color={DOC_STATUS[doc.status]?.color ?? "default"}
                          className="u-m-0"
                        >
                          {doc.status}
                        </Tag>
                      </Space>
                    </div>

                    <Space size={8}>
                      <Tooltip title="View">
                        <Button
                          type="text"
                          icon={<EyeOutlined />}
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/viewer/${doc.id}`);
                          }}
                        />
                      </Tooltip>
                      <Tooltip
                        title={
                          doc.status === "completed"
                            ? "Extract Data"
                            : "OCR not complete"
                        }
                      >
                        <Button
                          type="text"
                          icon={<ExperimentOutlined />}
                          disabled={doc.status !== "completed"}
                          onClick={(e) => handleOpenExtract(doc, e)}
                        />
                      </Tooltip>
                      <Tooltip
                        title={
                          doc.status === "completed"
                            ? "Run Workflow"
                            : "OCR not complete"
                        }
                      >
                        <Button
                          type="text"
                          icon={<PlayCircleOutlined />}
                          disabled={doc.status !== "completed"}
                          onClick={(e) => handleOpenRunWorkflow(doc, e)}
                        />
                      </Tooltip>
                      <Tooltip title="Download">
                        <Button
                          type="text"
                          icon={<DownloadOutlined />}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownload(doc);
                          }}
                        />
                      </Tooltip>
                      <Tooltip title="Delete">
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(doc.id);
                          }}
                        />
                      </Tooltip>
                    </Space>
                  </div>
                </Card>
              ))
            )}
          </div>
        )}
      </Card>

      <Modal
        title={
          <div className="modal-title-wrapper">
            <span className="modal-title-icon cyan">
              <ExperimentOutlined />
            </span>
            <span className="modal-title-text">
              Extract Data
              {extractModal.doc && (
                <Text type="secondary" style={{ fontSize: 13, fontWeight: 400, marginLeft: 8 }}>
                  — {extractModal.doc.name}
                </Text>
              )}
            </span>
          </div>
        }
        open={extractModal.open}
        onCancel={() => setExtractModal({ open: false, doc: null })}
        footer={
          <Space className="u-ui-58">
            <div>
              {extractResult && (
                <Space size={6}>
                  <Tag
                    color={extractResult.valid ? "success" : "warning"}
                    icon={
                      extractResult.valid ? (
                        <CheckCircleOutlined />
                      ) : (
                        <CloseCircleOutlined />
                      )
                    }
                  >
                    {extractResult.valid ? "Valid" : "Invalid"}
                  </Tag>
                  <Badge
                    count={`${
                      Object.values(extractResult.data || {}).filter(
                        (v) => v !== null && v !== undefined
                      ).length
                    }/${
                      Object.keys(extractResult.data || {}).length
                    } fields`}
                    className="u-ui-57"
                  />
                </Space>
              )}
            </div>
            <Space>
              <Button onClick={() => setExtractModal({ open: false, doc: null })}>
                Close
              </Button>
              <Button
                type="primary"
                icon={<ExperimentOutlined />}
                loading={extracting}
                onClick={handleRunExtract}
              >
                Run Extraction
              </Button>
            </Space>
          </Space>
        }
        width={620}
        destroyOnClose
      >
        <div className="u-mb-12">
          <Text type="secondary" className="u-ui-56">
            Schema (leave blank for auto-detect)
          </Text>
          <Select
            showSearch
            allowClear
            placeholder="Auto-detect schema…"
            value={selectedSchema}
            onChange={setSelectedSchema}
            options={Object.keys(schemas)
              .sort()
              .map((t) => ({ value: t, label: fmtSchema(t) }))}
            className="u-w-100pct"
            filterOption={(input, opt) =>
              opt.label.toLowerCase().includes(input.toLowerCase())
            }
          />
        </div>

        {extractError && (
          <Alert
            type="error"
            message={extractError}
            showIcon
            className="u-mb-12"
          />
        )}

        {extractResult && (
          <div>
            <div className="u-mb-10">
              <Space size={6}>
                <Text type="secondary" className="u-fs-12">Detected type:</Text>
                <Tag color="blue">{fmtSchema(extractResult.document_type)}</Tag>
              </Space>
            </div>

            {extractResult.errors?.length > 0 && (
              <Alert
                type="warning"
                message={extractResult.errors.join(" \u00b7 ")}
                className="u-ui-55"
              />
            )}

            <Descriptions
              bordered
              size="small"
              column={1}
              className="u-ui-54"
              items={Object.entries(extractResult.data || {}).map(([k, v]) => ({
                key: k,
                label: (
                  <Text code className="u-fs-12">
                    {k}
                  </Text>
                ),
                children:
                  v !== null && v !== undefined ? (
                    <Text className="u-fs-13">{String(v)}</Text>
                  ) : (
                    <Text type="secondary" className="u-fs-12">
                      &mdash;
                    </Text>
                  ),
              }))}
            />
          </div>
        )}

        {!extractResult && !extractError && !extracting && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Select a schema and click Run Extraction"
            className="u-m-24px-0"
          />
        )}

        {extracting && (
          <div className="u-ui-53">
            <Space direction="vertical">
              <ExperimentOutlined className="u-ui-52" />
              <Text type="secondary">Running extraction…</Text>
            </Space>
          </div>
        )}
      </Modal>

      {/* ── Run Workflow on Document ─────────────────────────────── */}
      <Modal
        title={
          <div className="modal-title-wrapper">
            <span className="modal-title-icon purple">
              <ApartmentOutlined />
            </span>
            <span className="modal-title-text">
              Run Workflow
              {wfRunModal.doc && (
                <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400, marginLeft: 8 }}>
                  — {wfRunModal.doc.name}
                </Typography.Text>
              )}
            </span>
          </div>
        }
        open={wfRunModal.open}
        onCancel={() => { setWfRunModal({ open: false, doc: null }); setWfRunResult(null); }}
        footer={
          <Space className="u-ui-58">
            <div>
              {wfRunResult && (
                <Space size={6}>
                  <Tag
                    color={
                      wfRunResult.final_result === "approved" || wfRunResult.final_result === "approved_after_review"
                        ? "success"
                        : wfRunResult.final_result === "declined" || wfRunResult.final_result === "declined_after_review"
                        ? "error"
                        : wfRunResult.final_result
                        ? "warning"
                        : "processing"
                    }
                  >
                    {wfRunResult.final_result
                      ? wfRunResult.final_result.replace(/_/g, " ").toUpperCase()
                      : (wfRunResult.status || "completed").toUpperCase()}
                  </Tag>
                  {wfRunResult.trace?.length > 0 && (
                    <Typography.Text type="secondary" className="u-fs-11">
                      {wfRunResult.trace.length} step{wfRunResult.trace.length !== 1 ? "s" : ""}
                    </Typography.Text>
                  )}
                </Space>
              )}
            </div>
            <Space>
              <Button onClick={() => { setWfRunModal({ open: false, doc: null }); setWfRunResult(null); }}>
                Close
              </Button>
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={wfRunRunning}
                disabled={!wfRunWorkflowId || wfRunDocLoading}
                onClick={handleRunWorkflow}
              >
                Run Workflow
              </Button>
            </Space>
          </Space>
        }
        width={640}
        destroyOnClose
      >
        {/* Workflow selector */}
        <div className="u-mb-14">
          <Typography.Text type="secondary" className="u-ui-56">Workflow</Typography.Text>
          <Select
            loading={wfRunWfLoading}
            showSearch
            allowClear
            placeholder={wfRunWfLoading ? "Loading workflows…" : wfRunWorkflows.length === 0 && !wfRunWfLoading ? "No active workflows found" : "Select a workflow…"}
            value={wfRunWorkflowId || undefined}
            onChange={(id) => { setWfRunWorkflowId(id || null); setWfRunResult(null); }}
            options={wfRunWorkflows.map((w) => ({ value: w.id, label: w.name, docType: w.document_type }))}
            className="u-w-100pct"
            optionFilterProp="label"
            optionRender={(opt) => (
              <Space>
                <ApartmentOutlined />
                <span>{opt.data.label}</span>
                {opt.data.docType && <Tag className="u-fs-10">{opt.data.docType}</Tag>}
              </Space>
            )}
          />
        </div>

        {/* Input data */}
        <div className="u-mb-14">
          <Typography.Text type="secondary" className="u-ui-56">
            Input Data (extracted from document — editable)
          </Typography.Text>
          {wfRunDocLoading ? (
            <div className="u-ui-53">
              <Spin size="small" />
              <Typography.Text type="secondary" className="u-ml-8">Extracting fields from document…</Typography.Text>
            </div>
          ) : (
            <Input.TextArea
              rows={7}
              value={wfRunInput}
              onChange={(e) => setWfRunInput(e.target.value)}
              placeholder='{"field": "value"}'
              style={{ fontFamily: "monospace", fontSize: 12 }}
            />
          )}
        </div>

        {/* Result */}
        {wfRunResult && (
          <div>
            <Alert
              type={
                wfRunResult.final_result === "approved" || wfRunResult.final_result === "approved_after_review"
                  ? "success"
                  : wfRunResult.final_result === "declined" || wfRunResult.final_result === "declined_after_review"
                  ? "error"
                  : "warning"
              }
              message={
                <Space>
                  <Typography.Text strong>
                    {wfRunResult.final_result
                      ? wfRunResult.final_result.replace(/_/g, " ").toUpperCase()
                      : (wfRunResult.status || "Completed").toUpperCase()}
                  </Typography.Text>
                  <Tag>{wfRunResult.status}</Tag>
                </Space>
              }
              showIcon
              className="u-mb-8"
            />
            <Button
              size="small"
              type="link"
              style={{ padding: 0 }}
              onClick={() =>
                Modal.info({
                  title: "Execution Trace",
                  width: 700,
                  content: (
                    <pre style={{ fontSize: 12, maxHeight: 420, overflow: "auto" }}>
                      {JSON.stringify(wfRunResult.trace, null, 2)}
                    </pre>
                  ),
                })
              }
            >
              View full trace
            </Button>
          </div>
        )}

        {!wfRunResult && !wfRunRunning && !wfRunDocLoading && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Select a workflow and click Run Workflow"
            className="u-m-24px-0"
          />
        )}

        {wfRunRunning && (
          <div className="u-ui-53">
            <Space direction="vertical" align="center">
              <ApartmentOutlined className="u-ui-52" />
              <Typography.Text type="secondary">Running workflow…</Typography.Text>
            </Space>
          </div>
        )}
      </Modal>
    </div>
  );
}
