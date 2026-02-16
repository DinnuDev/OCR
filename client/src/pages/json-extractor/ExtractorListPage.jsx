import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  Button,
  Card,
  Col,
  Empty,
  Input,
  Modal,
  Row,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExtractor } from '../../contexts/ExtractorContext.jsx';

const { Title, Text } = Typography;

export default function ExtractorListPage() {
  const navigate = useNavigate();
  const { extractors, createExtractor, deleteExtractor } = useExtractor();

  const [searchQuery, setSearchQuery] = useState('');
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [newExtractorName, setNewExtractorName] = useState('');
  const [newDocumentType, setNewDocumentType] = useState('');

  const handleCreateExtractor = () => {
    if (!newExtractorName.trim() || !newDocumentType.trim()) {
      return;
    }

    const extractor = createExtractor(newExtractorName, newDocumentType);
    setCreateModalVisible(false);
    setNewExtractorName('');
    setNewDocumentType('');
    navigate(`/json-extractor/builder/${extractor.id}`);
  };

  const handleDeleteExtractor = (extractorId, name) => {
    Modal.confirm({
      title: 'Delete Extractor',
      content: `Are you sure you want to delete "${name}"? This action cannot be undone.`,
      okText: 'Delete',
      okType: 'danger',
      onOk: () => {
        deleteExtractor(extractorId);
      },
    });
  };

  const handleDuplicate = (extractor) => {
    const duplicated = createExtractor(
      `${extractor.name} (copy)`,
      extractor.documentType
    );
    // Copy structure
    // In production, you'd deep clone the sections
    navigate(`/json-extractor/builder/${duplicated.id}`);
  };

  const filteredExtractors = extractors.filter(
    (ext) =>
      ext.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ext.documentType.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const columns = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (text, record) => (
        <Space direction="vertical" size={0}>
          <Text strong style={{ fontSize: '15px' }}>
            {text}
          </Text>
          <Text type="secondary" style={{ fontSize: '12px' }}>
            {record.documentType}
          </Text>
        </Space>
      ),
    },
    {
      title: 'Fields',
      key: 'fields',
      width: 100,
      align: 'center',
      render: (_, record) => {
        const countFields = (sections) => {
          return sections.reduce((count, section) => {
            if (!section.children) return count;
            return (
              count +
              section.children.reduce((c, child) => {
                if (child.type === 'section') {
                  return c + countFields([child]);
                }
                return c + 1;
              }, 0)
            );
          }, 0);
        };

        const fieldCount = countFields(record.sections || []);
        return <Tag color="blue">{fieldCount} fields</Tag>;
      },
    },
    {
      title: 'Sections',
      key: 'sections',
      width: 120,
      align: 'center',
      render: (_, record) => {
        const countSections = (sections) => {
          return sections.reduce((count, section) => {
            const subSections = section.children?.filter(
              (c) => c.type === 'section'
            );
            return count + 1 + (subSections ? countSections(subSections) : 0);
          }, 0);
        };

        const sectionCount = countSections(record.sections || []);
        return <Tag>{sectionCount} sections</Tag>;
      },
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 150,
      render: (date) => {
        const d = new Date(date);
        return (
          <Text type="secondary" style={{ fontSize: '12px' }}>
            {d.toLocaleDateString()} {d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 180,
      align: 'center',
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title="Edit">
            <Button
              type="text"
              icon={<EditOutlined />}
              onClick={() => navigate(`/json-extractor/builder/${record.id}`)}
            />
          </Tooltip>
          <Tooltip title="Duplicate">
            <Button
              type="text"
              icon={<CopyOutlined />}
              onClick={() => handleDuplicate(record)}
            />
          </Tooltip>
          <Tooltip title="Delete">
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={() => handleDeleteExtractor(record.id, record.name)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ marginBottom: 24 }}>
        <Row gutter={16} align="middle">
          <Col flex="auto">
            <Title level={3} style={{ margin: 0 }}>
              JSON Extractor Builder
            </Title>
            <Text type="secondary">
              Create and manage extraction configurations for fixed-layout documents
            </Text>
          </Col>
          <Col flex="none">
            <Button
              type="primary"
              icon={<PlusOutlined />}
              size="large"
              onClick={() => setCreateModalVisible(true)}
            >
              Create Extractor
            </Button>
          </Col>
        </Row>
      </div>

      {extractors.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <Input
            placeholder="Search extractors..."
            prefix={<SearchOutlined />}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            allowClear
            style={{ maxWidth: 400 }}
          />
        </div>
      )}

      {extractors.length === 0 ? (
        <Card>
          <Empty
            image={<FileTextOutlined style={{ fontSize: 80, color: '#d9d9d9' }} />}
            description={
              <Space direction="vertical" size={8}>
                <Text strong style={{ fontSize: '16px' }}>
                  No Extractors Yet
                </Text>
                <Text type="secondary">
                  Create your first JSON extractor to start building data extraction configs
                </Text>
              </Space>
            }
          >
            <Button
              type="primary"
              icon={<PlusOutlined />}
              size="large"
              onClick={() => setCreateModalVisible(true)}
            >
              Create Your First Extractor
            </Button>
          </Empty>
        </Card>
      ) : (
        <Card>
          <Table
            columns={columns}
            dataSource={filteredExtractors}
            rowKey="id"
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              showTotal: (total) => `Total ${total} extractors`,
            }}
            locale={{
              emptyText: (
                <Empty
                  description="No extractors found"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                />
              ),
            }}
          />
        </Card>
      )}

      {/* Create Modal */}
      <Modal
        title="Create New Extractor"
        open={createModalVisible}
        onCancel={() => {
          setCreateModalVisible(false);
          setNewExtractorName('');
          setNewDocumentType('');
        }}
        onOk={handleCreateExtractor}
        okText="Create"
        okButtonProps={{
          disabled: !newExtractorName.trim() || !newDocumentType.trim(),
        }}
      >
        <Space direction="vertical" size={16} style={{ width: '100%', marginTop: 16 }}>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 8 }}>
              Extractor Name <Text type="danger">*</Text>
            </Text>
            <Input
              placeholder="e.g., Invoice Extractor, Medical Form Parser"
              value={newExtractorName}
              onChange={(e) => setNewExtractorName(e.target.value)}
              onPressEnter={() => {
                if (newExtractorName.trim() && newDocumentType.trim()) {
                  handleCreateExtractor();
                }
              }}
              autoFocus
            />
          </div>

          <div>
            <Text strong style={{ display: 'block', marginBottom: 8 }}>
              Document Type <Text type="danger">*</Text>
            </Text>
            <Input
              placeholder="e.g., Invoice, Medical Form, ID Card"
              value={newDocumentType}
              onChange={(e) => setNewDocumentType(e.target.value)}
              onPressEnter={() => {
                if (newExtractorName.trim() && newDocumentType.trim()) {
                  handleCreateExtractor();
                }
              }}
            />
          </div>

          <div
            style={{
              backgroundColor: '#f6ffed',
              border: '1px solid #b7eb8f',
              borderRadius: '4px',
              padding: '12px',
            }}
          >
            <Text style={{ fontSize: '13px', color: '#52c41a' }}>
              💡 Tip: Choose a descriptive name that identifies the document layout you'll be
              extracting data from
            </Text>
          </div>
        </Space>
      </Modal>
    </div>
  );
}
