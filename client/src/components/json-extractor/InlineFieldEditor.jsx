import { Button, Card, Form, Input, Select, Space, Switch, Typography } from 'antd';
import { SaveOutlined, CloseOutlined, FileTextOutlined } from '@ant-design/icons';
import { useState, useEffect } from 'react';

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

  useEffect(() => {
    if (selection && ocrPreview) {
      // Auto-suggest field name from OCR text
      const suggestedName = ocrPreview
        .split(/\s+/)[0]
        ?.replace(/[^a-zA-Z0-9]/g, '')
        ?.toLowerCase();
      if (suggestedName) {
        form.setFieldValue('name', suggestedName);
      }
    }
  }, [selection, ocrPreview, form]);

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

  if (!selection || !selection.x || !selection.y || !selection.width || !selection.height) return null;

  const style = {
    position: 'absolute',
    left: `${(selection.x || 0) * zoom}px`,
    top: `${((selection.y || 0) + (selection.height || 0)) * zoom + 10}px`,
    zIndex: 1000,
    width: '300px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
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
      size="small"
      style={style}
      title={
        <Space>
          <FileTextOutlined />
          <Text strong>Add Field</Text>
        </Space>
      }
      extra={
        <Button
          type="text"
          size="small"
          icon={<CloseOutlined />}
          onClick={onCancel}
        />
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
        {ocrPreview && (
          <div
            style={{
              padding: '8px',
              backgroundColor: '#f0f0f0',
              borderRadius: '4px',
              marginBottom: '12px',
              fontSize: '12px',
              maxHeight: '60px',
              overflow: 'auto',
            }}
          >
            <Text type="secondary" style={{ fontSize: '11px' }}>
              OCR Preview:
            </Text>
            <div>{ocrPreview}</div>
          </div>
        )}

        <Form.Item
          name="name"
          label="Field Name"
          rules={[{ required: true, message: 'Required' }]}
        >
          <Input placeholder="e.g., invoice_number" />
        </Form.Item>

        <Form.Item name="sectionId" label="Section">
          <Select options={flattenSections(Array.isArray(sections) ? sections : [])} />
        </Form.Item>

        <Form.Item name="fieldType" label="Type">
          <Select options={fieldTypes} />
        </Form.Item>

        <Form.Item name="required" valuePropName="checked">
          <Space>
            <Switch size="small" />
            <Text style={{ fontSize: '12px' }}>Required field</Text>
          </Space>
        </Form.Item>

        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
          <Button size="small" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="primary"
            size="small"
            icon={<SaveOutlined />}
            onClick={handleSave}
            loading={loading}
          >
            Add Field
          </Button>
        </Space>
      </Form>
    </Card>
  );
}
