import { Button, Card, Space, Typography } from 'antd';
import { FolderOutlined, FileTextOutlined } from '@ant-design/icons';

const { Text } = Typography;

export default function SelectionTypeMenu({ selection, zoom = 1, onSelectType, onCancel }) {
  if (!selection || !selection.x || !selection.y || !selection.width || !selection.height) return null;

  const style = {
    position: 'absolute',
    left: `${(selection.x || 0) * zoom}px`,
    top: `${((selection.y || 0) + (selection.height || 0)) * zoom + 10}px`,
    zIndex: 1000,
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
  };

  return (
    <Card
      size="small"
      style={style}
      bodyStyle={{ padding: '12px' }}
    >
      <Space direction="vertical" size={8}>
        <Text strong style={{ fontSize: '13px' }}>
          What would you like to create?
        </Text>
        <Space size={8}>
          <Button
            icon={<FolderOutlined />}
            onClick={() => onSelectType('section')}
            type="primary"
          >
            Section
          </Button>
          <Button
            icon={<FileTextOutlined />}
            onClick={() => onSelectType('field')}
          >
            Field
          </Button>
          <Button onClick={onCancel} size="small">
            Cancel
          </Button>
        </Space>
        <Text type="secondary" style={{ fontSize: '11px' }}>
          Sections group fields, fields extract data
        </Text>
      </Space>
    </Card>
  );
}
