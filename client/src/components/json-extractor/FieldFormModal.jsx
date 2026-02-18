import { Form, Input, InputNumber, Modal, Radio, Select, Switch } from 'antd';
import { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';

const fieldTypes = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'radio', label: 'Radio' },
  { value: 'multi-line', label: 'Multi-line Text' },
  { value: 'table', label: 'Table' },
  { value: 'signature', label: 'Signature' },
  { value: 'custom', label: 'Custom' },
];

export default function FieldFormModal({
  visible,
  onCancel,
  onSubmit,
  initialData,
  sections,
  coordinates,
  currentPage,
}) {
  const { control, handleSubmit, watch, reset } = useForm({
    defaultValues: {
      name: '',
      fieldType: 'text',
      sectionId: '',
      required: false,
      pattern: '',
      customType: '',
      valueWhenChecked: 'true',
      valueWhenUnchecked: 'false',
      description: '',
    },
  });

  const fieldType = watch('fieldType');

  useEffect(() => {
    if (visible) {
      if (initialData) {
        reset({
          name: initialData.name || '',
          fieldType: initialData.type || 'text',
          sectionId: initialData.sectionId || '',
          required: initialData.validation?.required || false,
          pattern: initialData.validation?.pattern || '',
          customType: initialData.metadata?.customType || '',
          valueWhenChecked: initialData.metadata?.valueWhenChecked || 'true',
          valueWhenUnchecked: initialData.metadata?.valueWhenUnchecked || 'false',
          description: initialData.metadata?.description || '',
        });
      } else {
        reset({
          name: '',
          fieldType: 'text',
          sectionId: sections[0]?.id || '',
          required: false,
          pattern: '',
          customType: '',
          valueWhenChecked: 'true',
          valueWhenUnchecked: 'false',
          description: '',
        });
      }
    }
  }, [visible, initialData, sections, reset]);

  const flattenSections = (sectionList, prefix = '') => {
    let result = [];
    sectionList.forEach((section) => {
      const label = prefix ? `${prefix} / ${section.name}` : section.name;
      result.push({
        value: section.id,
        label: label,
      });
      if (section.children && section.children.length > 0) {
        const subsections = section.children.filter((c) => c.type === 'section');
        if (subsections.length > 0) {
          result = result.concat(flattenSections(subsections, label));
        }
      }
    });
    return result;
  };

  const sectionOptions = flattenSections(sections);

  const onFormSubmit = (data) => {
    const fieldData = {
      id: initialData?.id,
      name: data.name,
      fieldType: data.fieldType === 'custom' ? data.customType : data.fieldType,
      sectionId: data.sectionId,
      coordinates: coordinates || initialData?.coordinates,
      page: currentPage || initialData?.page,
      validation: {
        required: data.required,
        pattern: data.pattern || undefined,
      },
      metadata: {
        description: data.description,
        ...(data.fieldType === 'checkbox' || data.fieldType === 'radio'
          ? {
              valueWhenChecked: data.valueWhenChecked,
              valueWhenUnchecked: data.valueWhenUnchecked,
            }
          : {}),
        ...(data.fieldType === 'custom' ? { customType: data.customType } : {}),
      },
    };

    onSubmit(fieldData);
    reset();
  };

  return (
    <Modal
      title={initialData ? 'Edit Field' : 'Add Field'}
      open={visible}
      onCancel={onCancel}
      onOk={handleSubmit(onFormSubmit)}
      width={600}
      okText={initialData ? 'Update' : 'Add'}
    >
      <Form layout="vertical" style={{ marginTop: 16 }}>
        <Controller
          name="name"
          control={control}
          rules={{ required: 'Field name is required' }}
          render={({ field, fieldState: { error } }) => (
            <Form.Item
              label="Field Name"
              required
              validateStatus={error ? 'error' : ''}
              help={error?.message}
            >
              <Input
                {...field}
                placeholder="Enter field name"
                autoFocus
              />
            </Form.Item>
          )}
        />

        <Controller
          name="fieldType"
          control={control}
          rules={{ required: 'Field type is required' }}
          render={({ field }) => (
            <Form.Item label="Field Type" required>
              <Select {...field} options={fieldTypes} />
            </Form.Item>
          )}
        />

        {fieldType === 'custom' && (
          <Controller
            name="customType"
            control={control}
            rules={{ required: 'Custom type is required' }}
            render={({ field, fieldState: { error } }) => (
              <Form.Item
                label="Custom Type"
                required
                validateStatus={error ? 'error' : ''}
                help={error?.message}
              >
                <Input {...field} placeholder="Enter custom field type" />
              </Form.Item>
            )}
          />
        )}

        {(fieldType === 'checkbox' || fieldType === 'radio') && (
          <>
            <Controller
              name="valueWhenChecked"
              control={control}
              render={({ field }) => (
                <Form.Item label="Value When Checked">
                  <Input {...field} placeholder="true" />
                </Form.Item>
              )}
            />

            <Controller
              name="valueWhenUnchecked"
              control={control}
              render={({ field }) => (
                <Form.Item label="Value When Unchecked">
                  <Input {...field} placeholder="false" />
                </Form.Item>
              )}
            />
          </>
        )}

        <Controller
          name="sectionId"
          control={control}
          rules={{ required: 'Section is required' }}
          render={({ field, fieldState: { error } }) => (
            <Form.Item
              label="Section"
              required
              validateStatus={error ? 'error' : ''}
              help={error?.message}
            >
              <Select
                {...field}
                options={sectionOptions}
                placeholder="Select section"
                showSearch
                filterOption={(input, option) =>
                  option.label.toLowerCase().includes(input.toLowerCase())
                }
              />
            </Form.Item>
          )}
        />

        <Controller
          name="description"
          control={control}
          render={({ field }) => (
            <Form.Item label="Description">
              <Input.TextArea
                {...field}
                rows={2}
                placeholder="Optional field description"
              />
            </Form.Item>
          )}
        />

        <Controller
          name="required"
          control={control}
          render={({ field }) => (
            <Form.Item label="Validation">
              <Switch
                checked={field.value}
                onChange={field.onChange}
                checkedChildren="Required"
                unCheckedChildren="Optional"
              />
            </Form.Item>
          )}
        />

        {fieldType === 'text' && (
          <Controller
            name="pattern"
            control={control}
            render={({ field }) => (
              <Form.Item label="Validation Pattern (Regex)">
                <Input
                  {...field}
                  placeholder="e.g., ^[A-Z0-9]+$"
                  allowClear
                />
              </Form.Item>
            )}
          />
        )}

        {coordinates && (
          <Form.Item label="Coordinates">
            <div style={{ color: '#666', fontSize: '13px' }}>
              x: {Math.round(coordinates.x)}, y: {Math.round(coordinates.y)}, width:{' '}
              {Math.round(coordinates.width)}, height: {Math.round(coordinates.height)}
            </div>
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
