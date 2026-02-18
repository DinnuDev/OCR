import { Button, Card, Divider, Form, Input, Select, Space, Switch, Tag, Tooltip, Typography } from 'antd';
import { 
  SaveOutlined, 
  CloseOutlined, 
  FileTextOutlined,
  AimOutlined,
  EnvironmentOutlined,
  ColumnWidthOutlined,
  ColumnHeightOutlined,
  EyeOutlined,
  DragOutlined,
  BulbOutlined
} from '@ant-design/icons';
import { useState, useEffect, useRef } from 'react';
import { suggestFieldFromSelection, analyzeDocumentStructure } from '../../utils/fieldIntelligence.js';

const { Text } = Typography;

const fieldTypes = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'currency', label: 'Currency' },
];

export default function InlineFieldEditor({
  selection,
  zoom = 1,
  sections = [],
  ocrPreview,
  onSave,
  onCancel,
  defaultSectionId,
}) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const dragRef = useRef(null);
  const offsetRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(null);
  const positionRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!selection || !ocrPreview) return;
    
    try {
      const documentContext = analyzeDocumentStructure(sections);
      const intelligentSuggestion = suggestFieldFromSelection(
        { x: selection.x, y: selection.y, width: selection.width, height: selection.height },
        ocrPreview,
        documentContext
      );
      
      if (!intelligentSuggestion) return;
      
      setSuggestion(intelligentSuggestion);
      
      if (form && intelligentSuggestion.name && intelligentSuggestion.type) {
        form.setFieldsValue({
          name: intelligentSuggestion.name,
          fieldType: intelligentSuggestion.type,
        });
      }
    } catch (error) {
    }
  }, [selection, ocrPreview, sections, form]);

  const handleSave = async () => {
    if (!selection || !onSave) {
      return;
    }
    
    try {
      const values = await form.validateFields();
      if (!values) {
        return;
      }
      
      setLoading(true);
      
      onSave({
        ...values,
        coordinates: {
          x: selection.x,
          y: selection.y,
          width: selection.width,
          height: selection.height,
        },
        page: selection.page || 1,
        parentId: selection.parentSectionId || values.section,
      });
      
      setLoading(false);
    } catch (error) {
      setLoading(false);
    }
  };

  const handleMouseDown = (e) => {
    if (!e || !e.target) return;
    
    if (e.target.closest('.drag-handle')) {
      e.preventDefault();
      setIsDragging(true);
      offsetRef.current = { x: 0, y: 0 };
      document.body.style.cursor = 'grabbing';
      document.body.style.userSelect = 'none';
      const style = document.createElement('style');
      style.id = 'drag-cursor-style';
      style.innerHTML = `
        * {
          cursor: grabbing !important;
        }
      `;
      document.head.appendChild(style);
    }
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e) => {
      e.preventDefault();
      const newX = e.clientX - 150;
      const newY = e.clientY - 20;
      
      positionRef.current = { x: newX, y: newY };
      
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
      
      rafRef.current = requestAnimationFrame(() => {
        setPosition({ x: newX, y: newY });
      });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const style = document.getElementById('drag-cursor-style');
      if (style) {
        style.remove();
      }
    };

    document.addEventListener('mousemove', handleMouseMove, { passive: false });
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [isDragging]);

  useEffect(() => {
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const style = document.getElementById('drag-cursor-style');
      if (style) {
        style.remove();
      }
    };
  }, []);

  if (!selection || !selection.x || !selection.y || !selection.width || !selection.height) return null;

  const viewportWidth = window.innerWidth;
  const selectionRight = (selection.x + selection.width) * zoom;
  const selectionLeft = selection.x * zoom;
  const selectionBottom = (selection.y + selection.height) * zoom;
  
  const anchorLeft = selectionRight + 10 < viewportWidth - 320 
    ? selectionRight + 10 
    : Math.max(10, selectionLeft - 320);
  
  const defaultLeft = `${anchorLeft}px`;
  const defaultTop = `${selection.y * zoom}px`;

  const style = {
    position: 'fixed',
    left: position ? `${position.x}px` : defaultLeft,
    top: position ? `${position.y}px` : defaultTop,
    zIndex: isDragging ? 10000 : 1000,
    width: '300px',
    boxShadow: isDragging ? '0 8px 24px rgba(0,0,0,0.25)' : '0 4px 12px rgba(0,0,0,0.15)',
    cursor: isDragging ? 'grabbing' : 'default',
  };

  const flattenSections = (sectionList, prefix = '') => {
    if (!Array.isArray(sectionList)) return [];
    let result = [];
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
            <DragOutlined className="drag-handle" style={{ color: '#52c41a', cursor: 'grab' }} />
          </Tooltip>
          <FileTextOutlined style={{ color: '#52c41a' }} />
          <Text strong style={{ fontSize: '13px' }}>Add Field</Text>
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
          fieldType: 'text',
          required: false,
          sectionId: defaultSectionId || (Array.isArray(sections) && sections[0]?.id),
        }}
      >
        <div style={{ 
          backgroundColor: '#f5f5f5', 
          padding: '8px 12px', 
          borderRadius: '4px',
          marginBottom: '12px'
        }}>
          <Space size={4} wrap>
            <Tooltip title="Field coordinates">
              <Tag icon={<AimOutlined />} color="green" style={{ margin: 0 }}>
                Field Area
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

        {/* Nested Selection Indicator */}
        {selection.parentSectionId && (
          <div style={{
            padding: '6px 10px',
            backgroundColor: '#fff7e6',
            borderRadius: '4px',
            marginBottom: '12px',
            fontSize: '11px',
            border: '1px solid #ffd591',
          }}>
            <Space size={4}>
              <span style={{ color: '#fa8c16' }}>📂</span>
              <Text type="warning" style={{ fontSize: '11px' }}>
                Nested field (will be added to parent section)
              </Text>
            </Space>
          </div>
        )}

        {/* OCR Preview */}
        {ocrPreview && (
          <div
            style={{
              padding: '8px 12px',
              backgroundColor: '#e6f7ff',
              borderRadius: '4px',
              marginBottom: '12px',
              fontSize: '12px',
              maxHeight: '60px',
              overflow: 'auto',
              border: '1px solid #91d5ff',
            }}
          >
            <Space size={4} style={{ marginBottom: 4 }}>
              <EyeOutlined style={{ color: '#1890ff' }} />
              <Text type="secondary" style={{ fontSize: '11px', fontWeight: 500 }}>
                OCR Preview:
              </Text>
            </Space>
            <div style={{ fontSize: '11px', color: '#262626' }}>{ocrPreview}</div>
          </div>
        )}

        {/* AI Suggestion Indicator */}
        {suggestion && suggestion.confidence > 0.5 && (
          <div
            style={{
              padding: '6px 10px',
              backgroundColor: '#fff7e6',
              borderRadius: '4px',
              marginBottom: '12px',
              fontSize: '11px',
              border: '1px solid #ffd591',
            }}
          >
            <Space size={4}>
              <BulbOutlined style={{ color: '#fa8c16' }} />
              <Text style={{ fontSize: '11px', color: '#ad6800' }}>
                AI Suggestion: <Text strong>{suggestion.type}</Text> field
                {suggestion.confidence && ` (${Math.round(suggestion.confidence * 100)}% confident)`}
              </Text>
            </Space>
          </div>
        )}

        <Form.Item
          name="name"
          label={<Text strong style={{ fontSize: '12px' }}>Field Name</Text>}
          rules={[{ required: true, message: 'Required' }]}
          style={{ marginBottom: '12px' }}
        >
          <Input 
            placeholder="e.g., invoice_number" 
            autoFocus={!ocrPreview}
          />
        </Form.Item>

        <Form.Item 
          name="sectionId" 
          label={<Text strong style={{ fontSize: '12px' }}>Parent Section</Text>}
          style={{ marginBottom: '12px' }}
        >
          <Select 
            options={flattenSections(Array.isArray(sections) ? sections : [])}
            placeholder="Select section"
          />
        </Form.Item>

        <Form.Item 
          name="fieldType" 
          label={<Text strong style={{ fontSize: '12px' }}>Field Type</Text>}
          style={{ marginBottom: '12px' }}
        >
          <Select options={fieldTypes} />
        </Form.Item>

        <Form.Item name="required" valuePropName="checked" style={{ marginBottom: '12px' }}>
          <Space>
            <Switch size="small" />
            <Text style={{ fontSize: '12px' }}>Required field</Text>
          </Space>
        </Form.Item>

        <Divider style={{ margin: '12px 0' }} />

        <Text type="secondary" style={{ fontSize: '11px', display: 'block', marginBottom: 12 }}>
          💡 Fields extract specific data points from the selected area
        </Text>

        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
          <Tooltip title="Cancel without saving">
            <Button size="small" onClick={onCancel}>
              Cancel
            </Button>
          </Tooltip>
          <Tooltip title="Save field with coordinates">
            <Button
              type="primary"
              size="small"
              icon={<SaveOutlined />}
              onClick={handleSave}
              loading={loading}
            >
              Add Field
            </Button>
          </Tooltip>
        </Space>
      </Form>
    </Card>
  );
}
