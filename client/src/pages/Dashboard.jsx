import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  EyeOutlined,
  FileTextOutlined,
  PlusOutlined,
  ReloadOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Space,
  Statistic,
  Table,
  Typography,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getDocumentStats,
  getRecentDocuments,
} from "../services/documentService";

const { Title, Text } = Typography;

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    total: 0,
    processed: 0,
    pending: 0,
    thisWeek: 0,
    successRate: 0,
    storageUsed: 0,
    byType: [],
  });
  const [recentDocs, setRecentDocs] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsData, recentData] = await Promise.all([
        getDocumentStats(),
        getRecentDocuments(5),
      ]);
      setStats(statsData);
      setRecentDocs(recentData);
    } catch (error) {
      console.error("Failed to load dashboard data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const columns = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (text) => (
        <Space>
          <FileTextOutlined style={{ color: "#1890ff" }} />
          <Text strong>{text}</Text>
        </Space>
      ),
    },
    {
      title: "Type",
      dataIndex: "type",
      key: "type",
      render: (type) => <Text type="secondary">{type.toUpperCase()}</Text>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status) => (
        <Space>
          {status === "completed" ? (
            <CheckCircleOutlined style={{ color: "#52c41a" }} />
          ) : (
            <ClockCircleOutlined style={{ color: "#faad14" }} />
          )}
          <Text>{status.charAt(0).toUpperCase() + status.slice(1)}</Text>
        </Space>
      ),
    },
    {
      title: "Date",
      dataIndex: "uploadedAt",
      key: "uploadedAt",
      render: (date) => (
        <Text type="secondary">{new Date(date).toLocaleDateString()}</Text>
      ),
    },
    {
      title: "Action",
      key: "action",
      render: (_, record) => (
        <Button
          type="link"
          icon={<EyeOutlined />}
          onClick={() => navigate(`/viewer/${record.id}`)}
        >
          View
        </Button>
      ),
    },
  ];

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
          Dashboard
        </Title>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => navigate("/upload")}
        >
          Upload Document
        </Button>
        <Button
          icon={<ReloadOutlined />}
          onClick={loadData}
          loading={loading}
          style={{ marginLeft: 8 }}
        >
          Refresh
        </Button>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card" hoverable>
            <Statistic
              title="Total Documents"
              value={stats.total}
              prefix={<FileTextOutlined style={{ color: "#1890ff" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card" hoverable>
            <Statistic
              title="Processed"
              value={stats.processed}
              prefix={<CheckCircleOutlined style={{ color: "#52c41a" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card" hoverable>
            <Statistic
              title="Pending"
              value={stats.pending}
              prefix={<ClockCircleOutlined style={{ color: "#faad14" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card className="stat-card" hoverable>
            <Statistic
              title="This Week"
              value={stats.thisWeek}
              prefix={<UploadOutlined style={{ color: "#722ed1" }} />}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16}>
          <Card
            title="Recent Documents"
            extra={
              <Button type="link" onClick={() => navigate("/documents")}>
                View All
              </Button>
            }
          >
            {recentDocs.length > 0 ? (
              <Table
                dataSource={recentDocs}
                columns={columns}
                rowKey="id"
                pagination={false}
                size="small"
                loading={loading}
              />
            ) : (
              <Empty
                description="No documents yet"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <Button type="primary" onClick={() => navigate("/upload")}>
                  Upload Your First Document
                </Button>
              </Empty>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card title="Processing Overview">
            <div style={{ marginBottom: 16 }}>
              <Text>OCR Success Rate</Text>
              <Progress percent={stats.successRate} status="active" />
            </div>
            <div style={{ marginBottom: 16 }}>
              <Text>Storage Used</Text>
              <Progress percent={stats.storageUsed} strokeColor="#52c41a" />
            </div>
            <div>
              <Text>Documents by Type</Text>
              <div style={{ marginTop: 8 }}>
                {stats.byType.map((item) => (
                  <div
                    key={item.type}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 4,
                    }}
                  >
                    <Text type="secondary">{item.type.toUpperCase()}</Text>
                    <Text strong>{item.count}</Text>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  );
}
