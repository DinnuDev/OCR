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
  MoreOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  RobotOutlined,
  SearchOutlined,
  TableOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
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
  fetchDocumentFile,
  getDocuments,
  getSchemas,
  postProcessDocument,
} from "../../services/documentService";
import "./Documents.css";
import ExtractModal from "./ExtractModal";
import WorkflowRunModal from "./WorkflowRunModal";

import { DOC_STATUS, getFileTypeConfig } from "../../constants/ui";

const { Title, Text } = Typography;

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
  const [wfRunModal, setWfRunModal] = useState({ open: false, doc: null });

  const [modal, contextHolder] = Modal.useModal();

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
    setSelectedSchema(null);
    setExtractModal({ open: true, doc });
  };

  const handleExtractAll = async () => {
    const completedDocs = filteredDocuments.filter(doc => doc.status === "completed");
    if (completedDocs.length === 0) {
      message.warning("No completed documents to extract");
      return;
    }

    modal.confirm({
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
          } catch {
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

  const handleOpenRunWorkflow = (doc, e) => {
    if (e) e.stopPropagation();
    if (doc.status !== "completed") {
      message.warning("OCR must complete before running a workflow");
      return;
    }
    setWfRunModal({ open: true, doc });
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
    modal.confirm({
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
    modal.confirm({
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
      title: "Model",
      dataIndex: "extractionModel",
      key: "extractionModel",
      width: 160,
      render: (model) =>
        model ? (
          <Tag icon={<RobotOutlined />} color="purple">
            {model}
          </Tag>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>—</Text>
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
        {contextHolder}
        <div className="page-header-row">
          <Title level={3} className="u-m-0">
            Documents
          </Title>
          <Space>
            <Button
              icon={<BarChartOutlined />}
              onClick={() => navigate("/accuracy")}
            >
              ML Accuracy
            </Button>
            <Button type="primary" onClick={() => navigate("/upload")}>
              Upload New
            </Button>
          </Space>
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
      {contextHolder}
      <div className="page-header-row">
        <Title level={3} className="u-m-0">
          Documents
        </Title>
        <Space>
          <Button
            icon={<BarChartOutlined />}
            onClick={() => navigate("/accuracy")}
          >
            ML Accuracy
          </Button>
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
                        {doc.extractionModel && (
                          <div style={{ marginTop: 4 }}>
                            <Tag icon={<RobotOutlined />} color="purple" style={{ fontSize: 11 }}>
                              {doc.extractionModel}
                            </Tag>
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
                        {doc.extractionModel && (
                          <Tag icon={<RobotOutlined />} color="purple" className="u-m-0">
                            {doc.extractionModel}
                          </Tag>
                        )}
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
    </div>
  );
}
