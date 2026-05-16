import {
  ArrowLeftOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  LineChartOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  formatConfidence as _formatConfidence,
  getAccuracyDashboard,
  getAccuracyReport,
  getConfidenceColor,
  getLowPerformingFields,
} from "../../services/accuracyService";
import "./AccuracyDashboard.css";

const { Title, Text } = Typography;

export default function AccuracyDashboard() {
  const navigate = useNavigate();
  // Split loading states so each section is independently async
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [loadingReport, setLoadingReport] = useState(true);
  const [loadingLow, setLoadingLow] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [report, setReport] = useState([]);
  const [lowPerforming, setLowPerforming] = useState([]);
  const [selectedDocType, setSelectedDocType] = useState(null);
  const [threshold, setThreshold] = useState(70);
  const [errorDashboard, setErrorDashboard] = useState(null);
  const [errorReport, setErrorReport] = useState(null);
  const [errorLow, setErrorLow] = useState(null);
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const refreshingRef = useRef(false);

  // Dashboard summary — only fetched once (on mount) or on manual refresh
  const fetchDashboard = async () => {
    setLoadingDashboard(true);
    setErrorDashboard(null);
    try {
      const data = await getAccuracyDashboard();
      setDashboard(data);
      setLastRefreshed(new Date());
    } catch (err) {
      setErrorDashboard(err.message);
    } finally {
      setLoadingDashboard(false);
    }
  };

  // Accuracy report — refetched when doc type filter changes
  const fetchReport = async (docType) => {
    setLoadingReport(true);
    setErrorReport(null);
    try {
      const data = await getAccuracyReport(docType);
      setReport(data);
    } catch (err) {
      setErrorReport(err.message);
    } finally {
      setLoadingReport(false);
    }
  };

  // Low-performing fields — refetched when threshold changes
  const fetchLow = async (thresh) => {
    setLoadingLow(true);
    setErrorLow(null);
    try {
      const data = await getLowPerformingFields(thresh);
      setLowPerforming(data);
    } catch (err) {
      setErrorLow(err.message);
    } finally {
      setLoadingLow(false);
    }
  };

  // Initial load — all three in parallel
  useEffect(() => {
    fetchDashboard();
    fetchReport(null);
    fetchLow(70);
  }, []);

  // Only the report reacts to doc type changes
  useEffect(() => {
    if (loadingDashboard && loadingReport && loadingLow) return; // skip initial render
    fetchReport(selectedDocType);
  }, [selectedDocType]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only low-performing reacts to threshold changes
  useEffect(() => {
    if (loadingDashboard && loadingReport && loadingLow) return; // skip initial render
    fetchLow(threshold);
  }, [threshold]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefreshAll = async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    await Promise.all([fetchDashboard(), fetchReport(selectedDocType), fetchLow(threshold)]);
    refreshingRef.current = false;
  };

  const isRefreshing = loadingDashboard && loadingReport && loadingLow;

  const overallColumns = [
    {
      title: "Document Type",
      dataIndex: "document_type",
      key: "document_type",
      render: (text) => <Tag color="blue">{text}</Tag>,
    },
    {
      title: "Total Extractions",
      dataIndex: "total_extractions",
      key: "total_extractions",
      align: "right",
    },
    {
      title: "Accuracy",
      dataIndex: "accuracy",
      key: "accuracy",
      align: "right",
      render: (acc) => (
        <Tag color={getConfidenceColor(acc / 100)}>
          {acc != null ? `${acc.toFixed(1)}%` : "N/A"}
        </Tag>
      ),
      sorter: (a, b) => (a.accuracy || 0) - (b.accuracy || 0),
    },
    {
      title: "Avg Confidence",
      dataIndex: "avg_confidence",
      key: "avg_confidence",
      align: "right",
      render: (acc) => (
        <Tag color={getConfidenceColor(acc)}>
          {acc != null ? `${(acc * 100).toFixed(1)}%` : "N/A"}
        </Tag>
      ),
      sorter: (a, b) => (a.avg_confidence || 0) - (b.avg_confidence || 0),
    },
    {
      title: "Correct",
      dataIndex: "correct_extractions",
      key: "correct_extractions",
      align: "right",
      render: (count) => (count > 0 ? <Tag color="green">{count}</Tag> : <Text>0</Text>),
    },
  ];

  const lowPerformingColumns = [
    {
      title: "Document Type",
      dataIndex: "document_type",
      key: "document_type",
      render: (text) => <Tag color="blue">{text}</Tag>,
    },
    {
      title: "Field Name",
      dataIndex: "field_name",
      key: "field_name",
      render: (text) => <Text strong>{text}</Text>,
    },
    {
      title: "Accuracy",
      dataIndex: "accuracy",
      key: "accuracy",
      align: "right",
      render: (acc) => (
        <Progress
          percent={acc ? parseFloat(acc.toFixed(1)) : 0}
          status={acc < 50 ? "exception" : acc < 70 ? "normal" : "success"}
          size="small"
          style={{ width: 150 }}
        />
      ),
      sorter: (a, b) => (a.accuracy || 0) - (b.accuracy || 0),
    },
    {
      title: "Total Extractions",
      dataIndex: "total_extractions",
      key: "total_extractions",
      align: "right",
    },
    {
      title: "Correct",
      dataIndex: "correct_extractions",
      key: "correct_extractions",
      align: "right",
      render: (count) => (count > 0 ? <Tag color="green">{count}</Tag> : <Text>0</Text>),
    },
  ];

  return (
    <div className="accuracy-dashboard">
      <div className="dashboard-header">
        <Space align="center" style={{ width: "100%", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <Space align="center">
            <Button
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate("/documents")}
            >
              Documents
            </Button>
            <Title level={2} style={{ margin: 0 }}>
              <BarChartOutlined /> ML Accuracy Dashboard
            </Title>
          </Space>
          <Space size="small">
            {lastRefreshed && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                <ClockCircleOutlined style={{ marginRight: 4 }} />
                {lastRefreshed.toLocaleTimeString()}
              </Text>
            )}
            <Button
              icon={<ReloadOutlined spin={isRefreshing} />}
              onClick={handleRefreshAll}
              loading={isRefreshing}
            >
              Refresh
            </Button>
          </Space>
        </Space>
      </div>

      {/* Dashboard error banner */}
      {errorDashboard && (
        <Alert
          type="error"
          message="Failed to load accuracy summary"
          description={errorDashboard}
          showIcon
          closable
          style={{ marginBottom: 16 }}
        />
      )}

      {/* Overall Statistics */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        {[
          {
            title: "Overall Accuracy",
            tooltip: "Percentage of correctly extracted fields across all document types",
            value: dashboard?.overall?.accuracy || 0,
            precision: 1,
            suffix: "%",
            prefix: <CheckCircleOutlined />,
            valueStyle: {
              color:
                (dashboard?.overall?.accuracy || 0) >= 80
                  ? "#3f8600"
                  : (dashboard?.overall?.accuracy || 0) >= 60
                  ? "#1890ff"
                  : "#cf1322",
            },
            extra: (
              <Progress
                percent={Math.round(dashboard?.overall?.accuracy || 0)}
                showInfo={false}
                size="small"
                strokeColor={
                  (dashboard?.overall?.accuracy || 0) >= 80
                    ? "#52c41a"
                    : (dashboard?.overall?.accuracy || 0) >= 60
                    ? "#1677ff"
                    : "#ff4d4f"
                }
              />
            ),
          },
          {
            title: "Total Extractions",
            tooltip: "Total number of field extraction attempts recorded",
            value: dashboard?.overall?.total_extractions || 0,
            prefix: <ThunderboltOutlined />,
          },
          {
            title: "Total Corrections",
            tooltip: "Times users have manually corrected an extraction — used to improve the model",
            value: dashboard?.overall?.total_corrections || 0,
            prefix: <ExclamationCircleOutlined />,
            valueStyle: { color: "#faad14" },
          },
          {
            title: "Document Types",
            tooltip: "Number of distinct document types tracked",
            value: report.length,
            prefix: <LineChartOutlined />,
          },
        ].map(({ title, tooltip, value, precision, suffix, prefix, valueStyle, extra }) => (
          <Col key={title} xs={24} sm={12} md={6}>
            <Tooltip title={tooltip} placement="top">
              <Card hoverable>
                {loadingDashboard ? (
                  <Skeleton active paragraph={{ rows: 1 }} />
                ) : (
                  <>
                    <Statistic
                      title={title}
                      value={value}
                      precision={precision}
                      suffix={suffix}
                      prefix={prefix}
                      valueStyle={valueStyle}
                    />
                    {extra && <div style={{ marginTop: 8 }}>{extra}</div>}
                  </>
                )}
              </Card>
            </Tooltip>
          </Col>
        ))}
      </Row>

      {/* Top & Low Performers */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <TrophyOutlined style={{ color: "#faad14" }} />
                <span>Top Performing Fields</span>
              </Space>
            }
            size="small"
          >
            {loadingDashboard ? (
              <Skeleton active paragraph={{ rows: 5 }} />
            ) : dashboard?.top_performers && dashboard.top_performers.length > 0 ? (
              <div className="performers-list">
                {dashboard.top_performers.slice(0, 5).map((field, idx) => (
                  <div key={idx} className="performer-item">
                    <div className="performer-info">
                      <Text strong>{field.field_name}</Text>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {field.document_type}
                      </Text>
                    </div>
                    <Tag color={getConfidenceColor(field.accuracy / 100)}>
                      {field.accuracy?.toFixed(1)}%
                    </Tag>
                  </div>
                ))}
              </div>
            ) : (
              <Empty description="No data available" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <WarningOutlined style={{ color: "#ff4d4f" }} />
                <span>Fields Needing Improvement</span>
              </Space>
            }
            size="small"
          >
            {loadingDashboard ? (
              <Skeleton active paragraph={{ rows: 5 }} />
            ) : dashboard?.low_performers && dashboard.low_performers.length > 0 ? (
              <div className="performers-list">
                {dashboard.low_performers.slice(0, 5).map((field, idx) => (
                  <div key={idx} className="performer-item">
                    <div className="performer-info">
                      <Text strong>{field.field_name}</Text>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {field.document_type}
                      </Text>
                    </div>
                    <Tag color={getConfidenceColor(field.accuracy / 100)}>
                      {field.accuracy?.toFixed(1)}%
                    </Tag>
                  </div>
                ))}
              </div>
            ) : (
              <Empty
                description="All fields performing well!"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            )}
          </Card>
        </Col>
      </Row>

      {/* Accuracy Report by Document Type */}
      <Card
        title={
          <Space>
            <BarChartOutlined />
            <span>Accuracy by Document Type</span>
            {loadingReport && <Tag icon={<ReloadOutlined spin />} color="processing">Loading…</Tag>}
          </Space>
        }
        extra={
          <Select
            placeholder="All document types"
            allowClear
            value={selectedDocType}
            onChange={setSelectedDocType}
            style={{ width: "100%", maxWidth: 220 }}
            options={report.map((r) => ({
              value: r.document_type,
              label: r.document_type,
            }))}
          />
        }
        style={{ marginBottom: 24 }}
      >
        {errorReport && (
          <Alert type="error" message={errorReport} showIcon style={{ marginBottom: 12 }} />
        )}
        {loadingReport ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : report.length > 0 ? (
          <Table
            dataSource={report}
            columns={overallColumns}
            pagination={{ pageSize: 10, showSizeChanger: true, showQuickJumper: true }}
            rowKey={(record) => record.document_type}
            size="small"
            scroll={{ x: "max-content" }}
          />
        ) : (
          <Empty description="No accuracy data available yet. Process some documents to see metrics here." />
        )}
      </Card>

      {/* Low Performing Fields */}
      <Card
        title={
          <Space>
            <WarningOutlined />
            <span>Low Performing Fields</span>
            {loadingLow && <Tag icon={<ReloadOutlined spin />} color="processing">Loading…</Tag>}
            {!loadingLow && lowPerforming.length > 0 && (
              <Tag color="red">{lowPerforming.length} field{lowPerforming.length !== 1 ? "s" : ""}</Tag>
            )}
          </Space>
        }
        extra={
          <Space>
            <Text type="secondary" style={{ fontSize: 12 }}>Threshold:</Text>
            <Select
              value={threshold}
              onChange={setThreshold}
              style={{ width: 90 }}
              options={[
                { value: 50, label: "50%" },
                { value: 60, label: "60%" },
                { value: 70, label: "70%" },
                { value: 80, label: "80%" },
              ]}
            />
          </Space>
        }
      >
        {errorLow && (
          <Alert type="error" message={errorLow} showIcon style={{ marginBottom: 12 }} />
        )}
        {loadingLow ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : lowPerforming.length > 0 ? (
          <>
            <Alert
              type="warning"
              message={`${lowPerforming.length} field${lowPerforming.length !== 1 ? "s" : ""} below ${threshold}% accuracy`}
              description="Consider collecting more corrections or running a Training Studio session for these fields."
              showIcon
              style={{ marginBottom: 16 }}
            />
            <Table
              dataSource={lowPerforming}
              columns={lowPerformingColumns}
              pagination={{ pageSize: 10, showSizeChanger: true }}
              rowKey={(record) => `${record.document_type}-${record.field_name}`}
              size="small"
              scroll={{ x: "max-content" }}
            />
          </>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <span>
                All fields are above <strong>{threshold}%</strong> accuracy
              </span>
            }
          />
        )}
      </Card>
    </div>
  );
}
