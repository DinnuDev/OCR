import { Button, Card, Space, Tooltip, Typography } from 'antd';
import { FolderOutlined, FileTextOutlined, CloseOutlined } from '@ant-design/icons';

const { Text } = Typography;

export default function SelectionTypeMenu({ selection, zoom = 1, onSelectType, onCancel }) {
  if (!selection || !selection.x || !selection.y || !selection.width || !selection.height) return null;

  const style = {
    position: 'absolute',
    left: `${(selection.x || 0) * zoom}px`,
    top: `${((selection.y || 0) + (selection.height || 0)) * zoom + 10}px`,
    zIndex: 1000,
    boxShadow: '0 6px 16px rgba(0,0,0,0.12)',
    border: '1px solid #d9d9d9',
  };

  return (
    <Card
      size="small"
      style={style}
      bodyStyle={{ padding: '16px' }}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Text strong style={{ fontSize: '13px', display: 'block', textAlign: 'center' }}>
          What would you like to create?
        </Text>
        
        <Space size={8} style={{ width: '100%', justifyContent: 'center' }}>
          <Tooltip title="Create a section to group related fields">
            <Button
              icon={<FolderOutlined />}
              onClick={() => onSelectType('section')}
              type="primary"
              style={{ 
                backgroundColor: '#1890ff',
                borderColor: '#1890ff'
              }}
            >
              Section
            </Button>
          </Tooltip>
          
          <Tooltip title="Create a field to extract specific data">
            <Button
              icon={<FileTextOutlined />}
              onClick={() => onSelectType('field')}
              style={{ 
                backgroundColor: '#52c41a',
                borderColor: '#52c41a',
                color: 'white'
              }}
            >
              Field
            </Button>
          </Tooltip>
        </Space>

        <Tooltip title="Cancel selection (Esc)">
          <Button 
            onClick={onCancel} 
            size="small" 
            block
            icon={<CloseOutlined />}
          >
            Cancel
          </Button>
        </Tooltip>
        
        <Text type="secondary" style={{ fontSize: '11px', display: 'block', textAlign: 'center' }}>
          💡 Sections group fields • Fields extract data
        </Text>
      </Space>
    </Card>
  );
}
