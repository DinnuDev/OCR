import {
  AppstoreOutlined,
  CheckCircleOutlined,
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
  getDocuments,
  getFileContent,
  getSchemas,
  postProcessDocument,
} from "../services/documentService";

const { Title, Text } = Typography;

const fmtSchema = (s) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const typeIcons = {
  pdf: <FilePdfOutlined style={{ color: "#ff4d4f" }} />,
  tiff: <FileImageOutlined style={{ color: "#722ed1" }} />,
  png: <FileImageOutlined style={{ color: "#13c2c2" }} />,
  jpg: <FileImageOutlined style={{ color: "#13c2c2" }} />,
  jpeg: <FileImageOutlined style={{ color: "#13c2c2" }} />,
  docx: <FileWordOutlined style={{ color: "#1890ff" }} />,
  xlsx: <FileExcelOutlined style={{ color: "#52c41a" }} />,
  default: <FileTextOutlined style={{ color: "#666" }} />,
};

const statusColors = {
  completed: "success",
  processing: "processing",
  pending: "warning",
  failed: "error",
};

export default function Documents() {
  const navigate = useNavigate();
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("cards"); // table | cards | list
  const [selectedRows, setSelectedRows] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [schemas, setSchemas] = useState({});

  // Extraction modal state
  const [extractModal, setExtractModal] = useState({ open: false, doc: null });
  const [selectedSchema, setSelectedSchema] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [extractResult, setExtractResult] = useState(null);
  const [extractError, setExtractError] = useState(null);

  // Load documents on mount and provide refresh capability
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

  const handleDownload = (record) => {
    const fileContent = getFileContent(record.id);
    if (fileContent) {
      const link = document.createElement("a");
      link.href = fileContent;
      link.download = record.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      message.success("Download started");
    } else {
      message.warning("File content not available for download");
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
          {typeIcons[record.type] || typeIcons.default}
          <Text
            strong
            style={{ cursor: "pointer" }}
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
        <Tag color={statusColors[status]}>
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
        <div
          style={{
            marginBottom: 24,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Title level={3} style={{ margin: 0 }}>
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
      <div
        style={{
          marginBottom: 24,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Title level={3} style={{ margin: 0 }}>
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
        <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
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
              style={{ width: "100%" }}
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
              style={{ width: "100%" }}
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
            style={{ display: "flex", justifyContent: "flex-end" }}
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

        {/* Table View */}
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

        {/* Cards View - Amazon Style Product Cards */}
        {viewMode === "cards" && (
          <Row gutter={[16, 16]}>
            {filteredDocuments.length === 0 ? (
              <Col span={24}>
                <Empty description="No documents match your filters" />
              </Col>
            ) : (
              filteredDocuments.map((doc) => (
                <Col xs={24} sm={12} md={8} lg={6} xl={4} key={doc.id}>
                  <Card
                    hoverable
                    className="document-card"
                    onClick={() => navigate(`/viewer/${doc.id}`)}
                    cover={
                      <div
                        style={{
                          height: 180,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background:
                            "linear-gradient(135deg, #f5f7fa 0%, #e4e8ec 100%)",
                          overflow: "hidden",
                          position: "relative",
                        }}
                      >
                        {doc.preview &&
                        ["png", "jpg", "jpeg", "gif", "webp"].includes(
                          doc.type,
                        ) ? (
                          <img
                            src={doc.preview}
                            alt={doc.name}
                            style={{
                              maxWidth: "100%",
                              maxHeight: "100%",
                              objectFit: "contain",
                            }}
                            onError={(e) => {
                              e.target.style.display = "none";
                              e.target.nextSibling.style.display = "flex";
                            }}
                          />
                        ) : null}
                        <div
                          style={{
                            display:
                              doc.preview &&
                              ["png", "jpg", "jpeg", "gif", "webp"].includes(
                                doc.type,
                              )
                                ? "none"
                                : "flex",
                            fontSize: 64,
                            color: "#8c8c8c",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          {typeIcons[doc.type] || typeIcons.default}
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {doc.type.toUpperCase()}
                          </Text>
                        </div>
                        <Tag
                          color={statusColors[doc.status]}
                          style={{
                            position: "absolute",
                            top: 8,
                            right: 8,
                            margin: 0,
                          }}
                        >
                          {doc.status}
                        </Tag>
                      </div>
                    }
                    actions={[
                      <Tooltip title="View" key="view">
                        <EyeOutlined
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/viewer/${doc.id}`);
                          }}
                        />
                      </Tooltip>,
                      <Tooltip
                        title={
                          doc.status === "completed"
                            ? "Extract Data"
                            : "OCR not complete"
                        }
                        key="extract"
                      >
                        <ExperimentOutlined
                          style={{
                            color:
                              doc.status === "completed" ? "#1677ff" : "#d9d9d9",
                          }}
                          onClick={(e) => handleOpenExtract(doc, e)}
                        />
                      </Tooltip>,
                      <Tooltip title="Download" key="download">
                        <DownloadOutlined
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownload(doc);
                          }}
                        />
                      </Tooltip>,
                      <Tooltip title="Delete" key="delete">
                        <DeleteOutlined
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(doc.id);
                          }}
                          style={{ color: "#ff4d4f" }}
                        />
                      </Tooltip>,
                    ]}
                  >
                    <Card.Meta
                      title={
                        <Text
                          ellipsis={{ tooltip: doc.name }}
                          style={{ fontSize: 14 }}
                        >
                          {doc.name}
                        </Text>
                      }
                      description={
                        <Space
                          direction="vertical"
                          size={2}
                          style={{ width: "100%" }}
                        >
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {doc.size} •{" "}
                            {new Date(doc.uploadedAt).toLocaleDateString()}
                          </Text>
                        </Space>
                      }
                    />
                  </Card>
                </Col>
              ))
            )}
          </Row>
        )}

        {/* List View - Compact List */}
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
                  style={{ marginBottom: 8 }}
                  onClick={() => navigate(`/viewer/${doc.id}`)}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 16 }}
                  >
                    {/* Thumbnail */}
                    <div
                      style={{
                        width: 60,
                        height: 60,
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "#f5f5f5",
                        borderRadius: 4,
                        overflow: "hidden",
                      }}
                    >
                      {doc.preview &&
                      ["png", "jpg", "jpeg", "gif", "webp"].includes(
                        doc.type,
                      ) ? (
                        <img
                          src={doc.preview}
                          alt={doc.name}
                          style={{
                            maxWidth: "100%",
                            maxHeight: "100%",
                            objectFit: "cover",
                          }}
                          onError={(e) => {
                            e.target.style.display = "none";
                            e.target.parentElement.innerHTML = `<span style="font-size: 24px">${doc.type === "pdf" ? "📄" : "📁"}</span>`;
                          }}
                        />
                      ) : (
                        <span style={{ fontSize: 28 }}>
                          {typeIcons[doc.type] || typeIcons.default}
                        </span>
                      )}
                    </div>

                    {/* Document Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        strong
                        ellipsis
                        style={{ display: "block", marginBottom: 4 }}
                      >
                        {doc.name}
                      </Text>
                      <Space size={16}>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {doc.type.toUpperCase()}
                        </Text>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {doc.size}
                        </Text>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {new Date(doc.uploadedAt).toLocaleDateString()}
                        </Text>
                        <Tag
                          color={statusColors[doc.status]}
                          style={{ margin: 0 }}
                        >
                          {doc.status}
                        </Tag>
                      </Space>
                    </div>

                    {/* Actions */}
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

      {/* ── Extraction Modal ── */}
      <Modal
        title={
          <Space>
            <ExperimentOutlined style={{ color: "#1677ff" }} />
            <span>Extract Data</span>
            {extractModal.doc && (
              <Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
                — {extractModal.doc.name}
              </Text>
            )}
          </Space>
        }
        open={extractModal.open}
        onCancel={() => setExtractModal({ open: false, doc: null })}
        footer={
          <Space style={{ width: "100%", justifyContent: "space-between" }}>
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
                    style={{ backgroundColor: "#1677ff", fontSize: 11 }}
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
        <div style={{ marginBottom: 12 }}>
          <Text type="secondary" style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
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
            style={{ width: "100%" }}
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
            style={{ marginBottom: 12 }}
          />
        )}

        {extractResult && (
          <div>
            <div style={{ marginBottom: 10 }}>
              <Space size={6}>
                <Text type="secondary" style={{ fontSize: 12 }}>Detected type:</Text>
                <Tag color="blue">{fmtSchema(extractResult.document_type)}</Tag>
              </Space>
            </div>

            {extractResult.errors?.length > 0 && (
              <Alert
                type="warning"
                message={extractResult.errors.join(" \u00b7 ")}
                style={{ marginBottom: 10, fontSize: 12 }}
              />
            )}

            <Descriptions
              bordered
              size="small"
              column={1}
              style={{ maxHeight: 360, overflow: "auto" }}
              items={Object.entries(extractResult.data || {}).map(([k, v]) => ({
                key: k,
                label: (
                  <Text code style={{ fontSize: 12 }}>
                    {k}
                  </Text>
                ),
                children:
                  v !== null && v !== undefined ? (
                    <Text style={{ fontSize: 13 }}>{String(v)}</Text>
                  ) : (
                    <Text type="secondary" style={{ fontSize: 12 }}>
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
            style={{ margin: "24px 0" }}
          />
        )}

        {extracting && (
          <div style={{ textAlign: "center", padding: "32px 0" }}>
            <Space direction="vertical">
              <ExperimentOutlined style={{ fontSize: 28, color: "#1677ff" }} />
              <Text type="secondary">Running extraction…</Text>
            </Space>
          </div>
        )}
      </Modal>
    </div>
  );
}
