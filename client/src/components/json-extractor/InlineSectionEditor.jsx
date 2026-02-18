import { Button, Card, Divider, Form, Input, Select, Space, Tag, Tooltip, Typography } from 'antd';
import { 
  SaveOutlined, 
  CloseOutlined, 
  FolderOutlined, 
  AimOutlined,
  EnvironmentOutlined,
  ColumnWidthOutlined,
  ColumnHeightOutlined,
  DragOutlined
} from '@ant-design/icons';
import { useState, useRef, useEffect } from 'react';

const { Text } = Typography;

export default function InlineSectionEditor({
  selection,
  zoom = 1,
  sections = [],
  onSave,
  onCancel,
}) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const dragRef = useRef(null);
  const offsetRef = useRef({ x: 0, y: 0 });

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      onSave({
        ...values,
        coordinates: {
          x: selection.x,
          y: selection.y,
          width: selection.width,
          height: selection.height,
        },
        page: selection.page,
      });
      setLoading(false);
    } catch (error) {
      console.error('Validation failed:', error);
    }
  };

  const handleMouseDown = (e) => {
    if (e.target.closest('.drag-handle')) {
      setIsDragging(true);
      const rect = dragRef.current?.getBoundingClientRect();
      if (rect) {
        offsetRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        };
      }
    }
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e) => {
      const newX = e.clientX - offsetRef.current.x;
      const newY = e.clientY - offsetRef.current.y;
      setPosition({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  if (!selection || !selection.x || !selection.y || !selection.width || !selection.height) return null;

  const style = {
    position: 'absolute',
    left: position.x !== 0 ? `${position.x}px` : `${(selection.x || 0) * zoom}px`,
    top: position.y !== 0 ? `${position.y}px` : `${((selection.y || 0) + (selection.height || 0)) * zoom + 10}px`,
    zIndex: 1000,
    width: '300px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    cursor: isDragging ? 'grabbing' : 'default',
  };

  const flattenSections = (sectionList, prefix = '') => {
    let result = [{ value: null, label: 'Root (No parent)' }];
    if (!Array.isArray(sectionList)) return result;
    sectionList.forEach((section) => {
      if (!section || !section.id || !section.name) return;
      const label = prefix ? `${prefix} / ${section.name}` : section.name;
      result.push({ value: section.id, label });
      if (section.children?.length > 0) {
        const subsections = section.children.filter((c) => c && c.type === 'section');
        if (subsections.length > 0) {
          result = result.concat(flattenSections(subsections, label));
        }
      }
    });
    return result;
  };

  return (
    <Card
      ref={dragRef}
      size="small"
      style={style}
      onMouseDown={handleMouseDown}
      title={
        <Space size={8}>
          <Tooltip title="Drag to move">
            <DragOutlined className="drag-handle" style={{ color: '#1890ff', cursor: 'grab' }} />
          </Tooltip>
          <FolderOutlined style={{ color: '#1890ff' }} />
          <Text strong style={{ fontSize: '13px' }}>Add Section</Text>
        </Space>
      }
      extra={
        <Tooltip title="Cancel (Esc)">
          <Button 
            type="text" 
            size="small" 
            icon={<CloseOutlined />} 
            onClick={onCancel}
            style={{ color: '#999' }}
          />
        </Tooltip>
      }
    >
      <Form
        form={form}
        layout="vertical"
        size="small"
        initialValues={{
          parentId: null,
        }}
      >
        {/* Coordinate Info */}
        <div style={{ 
          backgroundColor: '#f5f5f5', 
          padding: '8px 12px', 
          borderRadius: '4px',
          marginBottom: '12px'
        }}>
          <Space size={4} wrap>
            <Tooltip title="Selection coordinates">
              <Tag icon={<AimOutlined />} color="blue" style={{ margin: 0 }}>
                Area Selected
              </Tag>
            </Tooltip>
            <Tooltip title="X position">
              <Tag icon={<EnvironmentOutlined />} style={{ margin: 0, fontSize: '11px' }}>
                X: {Math.round(selection.x || 0)}
              </Tag>
            </Tooltip>
            <Tooltip title="Y position">
              <Tag icon={<EnvironmentOutlined />} style={{ margin: 0, fontSize: '11px' }}>
                Y: {Math.round(selection.y || 0)}
              </Tag>
            </Tooltip>
            <Tooltip title="Width">
              <Tag icon={<ColumnWidthOutlined />} style={{ margin: 0, fontSize: '11px' }}>
                W: {Math.round(selection.width || 0)}
              </Tag>
            </Tooltip>
            <Tooltip title="Height">
              <Tag icon={<ColumnHeightOutlined />} style={{ margin: 0, fontSize: '11px' }}>
                H: {Math.round(selection.height || 0)}
              </Tag>
            </Tooltip>
          </Space>
        </div>

        <Form.Item
          name="name"
          label={<Text strong style={{ fontSize: '12px' }}>Section Name</Text>}
          rules={[{ required: true, message: 'Required' }]}
          style={{ marginBottom: '12px' }}
        >
          <Input 
            placeholder="e.g., Billing Information" 
            autoFocus
          />
        </Form.Item>

        <Form.Item 
          name="parentId" 
          label={<Text strong style={{ fontSize: '12px' }}>Parent Section</Text>}
          style={{ marginBottom: '12px' }}
        >
          <Select 
            options={flattenSections(Array.isArray(sections) ? sections : [])}
            placeholder="Select parent section (optional)"
          />
        </Form.Item>

        <Divider style={{ margin: '12px 0' }} />

        <Text type="secondary" style={{ fontSize: '11px', display: 'block', marginBottom: 12 }}>
          💡 Sections define areas in the document and can contain fields or nested sections
        </Text>

        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
          <Tooltip title="Cancel without saving">
            <Button size="small" onClick={onCancel}>
              Cancel
            </Button>
          </Tooltip>
          <Tooltip title="Save section with coordinates">
            <Button
              type="primary"
              size="small"
              icon={<SaveOutlined />}
              onClick={handleSave}
              loading={loading}
            >
              Add Section
            </Button>
          </Tooltip>
        </Space>
      </Form>
    </Card>
  );
}
