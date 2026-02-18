import { Button, Card, Form, Input, Select, Space, Typography } from 'antd';
import { SaveOutlined, CloseOutlined, FolderOutlined } from '@ant-design/icons';
import { useState } from 'react';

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
      size="small"
      style={style}
      title={
        <Space>
          <FolderOutlined />
          <Text strong>Add Section</Text>
        </Space>
      }
      extra={
        <Button type="text" size="small" icon={<CloseOutlined />} onClick={onCancel} />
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
        <Form.Item
          name="name"
          label="Section Name"
          rules={[{ required: true, message: 'Required' }]}
        >
          <Input placeholder="e.g., Billing Information" />
        </Form.Item>

        <Form.Item name="parentId" label="Parent Section">
          <Select options={flattenSections(Array.isArray(sections) ? sections : [])} />
        </Form.Item>

        <Text type="secondary" style={{ fontSize: '11px', display: 'block', marginBottom: 12 }}>
          Sections help organize fields into logical groups
        </Text>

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
            Add Section
          </Button>
        </Space>
      </Form>
    </Card>
  );
}
