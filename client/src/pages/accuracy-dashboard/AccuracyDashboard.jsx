import {
  BarChartOutlined,
  CheckCircleOutlined,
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
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import { useEffect, useState } from "react";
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
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [report, setReport] = useState([]);
  const [lowPerforming, setLowPerforming] = useState([]);
  const [selectedDocType, setSelectedDocType] = useState(null);
  const [threshold, setThreshold] = useState(70);
  const [error, setError] = useState(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashboardData, reportData, lowPerformingData] = await Promise.all([
        getAccuracyDashboard(),
        getAccuracyReport(selectedDocType),
        getLowPerformingFields(threshold),
      ]);

      setDashboard(dashboardData);
      setReport(reportData);
      setLowPerforming(lowPerformingData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedDocType, threshold]);

  if (loading) {
    return (
      <div style={{ textAlign: "center", marginTop: 100 }}>
        <Spin size="large" tip="Loading accuracy metrics..." />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          message="Failed to load accuracy dashboard"
          description={error}
          showIcon
        />
      </div>
    );
  }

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
        <Space align="center" style={{ width: "100%", justifyContent: "space-between" }}>
          <Title level={2}>
            <BarChartOutlined /> ML Accuracy Dashboard
          </Title>
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            Refresh
          </Button>
        </Space>
      </div>

      {/* Overall Statistics */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Overall Accuracy"
              value={dashboard?.overall?.accuracy || 0}
              precision={1}
              suffix="%"
              valueStyle={{
                color:
                  (dashboard?.overall?.accuracy || 0) >= 80
                    ? "#3f8600"
                    : (dashboard?.overall?.accuracy || 0) >= 60
                    ? "#1890ff"
                    : "#cf1322",
              }}
              prefix={<CheckCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Total Extractions"
              value={dashboard?.overall?.total_extractions || 0}
              prefix={<ThunderboltOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Total Corrections"
              value={dashboard?.overall?.total_corrections || 0}
              prefix={<ExclamationCircleOutlined />}
              valueStyle={{ color: "#faad14" }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Document Types"
              value={report.length}
              prefix={<LineChartOutlined />}
            />
          </Card>
        </Col>
      </Row>

      {/* Top & Low Performers */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <TrophyOutlined />
                <span>Top Performing Fields</span>
              </Space>
            }
            size="small"
          >
            {dashboard?.top_performers && dashboard.top_performers.length > 0 ? (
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
                <WarningOutlined />
                <span>Fields Needing Improvement</span>
              </Space>
            }
            size="small"
          >
            {dashboard?.low_performers && dashboard.low_performers.length > 0 ? (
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
          </Space>
        }
        extra={
          <Select
            placeholder="Filter by document type"
            allowClear
            value={selectedDocType}
            onChange={setSelectedDocType}
            style={{ width: "100%", maxWidth: 200 }}
            options={report.map((r) => ({
              value: r.document_type,
              label: r.document_type,
            }))}
          />
        }
        style={{ marginBottom: 24 }}
      >
        {report.length > 0 ? (
          <Table
            dataSource={report}
            columns={overallColumns}
            pagination={{ pageSize: 10 }}
            rowKey={(record) => record.document_type}
            size="small"
            scroll={{ x: "max-content" }}
        ) : (
          <Empty description="No accuracy data available yet" />
        )}
      </Card>

      {/* Low Performing Fields */}
      <Card
        title={
          <Space>
            <WarningOutlined />
            <span>Low Performing Fields</span>
          </Space>
        }
        extra={
          <Space>
            <Text>Threshold:</Text>
            <Select
              value={threshold}
              onChange={setThreshold}
              style={{ width: 100 }}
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
        {lowPerforming.length > 0 ? (
          <>
            <Alert
              type="warning"
              message={`Found ${lowPerforming.length} field(s) with accuracy below ${threshold}%`}
              description="Consider adding more aliases, collecting more corrections, or training a custom model for these fields."
              showIcon
              style={{ marginBottom: 16 }}
            />
            <Table
              dataSource={lowPerforming}
              columns={lowPerformingColumns}
              pagination={{ pageSize: 10 }}
              rowKey={(record) => `${record.document_type}-${record.field_name}`}
              size="small"
              scroll={{ x: "max-content" }}
          </>
        ) : (
          <Empty description={`All fields have accuracy above ${threshold}%`} />
        )}
      </Card>
    </div>
  );
}
