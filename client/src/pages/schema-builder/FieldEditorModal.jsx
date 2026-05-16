import { EditOutlined, PlusOutlined, SaveOutlined } from "@ant-design/icons";
import {
  Checkbox,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Typography,
} from "antd";
import { useEffect } from "react";
import { ModalTitle } from "../../components/common";
import { SCHEMAS } from "../../constants/labels.js";

const { Text } = Typography;

const FIELD_TYPES = [
  { value: "string", label: SCHEMAS.FIELD_TYPES.STRING },
  { value: "number", label: SCHEMAS.FIELD_TYPES.NUMBER },
  { value: "date",   label: SCHEMAS.FIELD_TYPES.DATE },
];

const EMPTY_FIELD = {
  name: "",
  type: "string",
  required: false,
  aliases: [],
  regex: "",
  pattern: "",
};

export default function FieldEditorModal({ open, initial, onOk, onCancel }) {
  const [form] = Form.useForm();

  useEffect(() => {
    if (open) form.setFieldsValue(initial || EMPTY_FIELD);
  }, [open, initial, form]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      onOk(values);
    } catch {
      // validation errors handled by Form
    }
  };

  return (
    <Modal
      title={
        <ModalTitle
          icon={initial?.name ? <EditOutlined /> : <PlusOutlined />}
          iconClass={initial?.name ? "warning" : "success"}
          title={
            initial?.name
              ? SCHEMAS.FIELD_MODAL.EDIT_TITLE(initial.name)
              : SCHEMAS.FIELD_MODAL.ADD_TITLE
          }
        />
      }
      open={open}
      onOk={handleOk}
      onCancel={onCancel}
      okText={SCHEMAS.FIELD_MODAL.SAVE_BTN}
      cancelText={SCHEMAS.FIELD_MODAL.CANCEL_BTN}
      width={560}
      destroyOnClose
      okButtonProps={{ icon: <SaveOutlined /> }}
    >
      <Form form={form} layout="vertical" initialValues={EMPTY_FIELD} className="u-pt-8">
        <Row gutter={12}>
          <Col span={14}>
            <Form.Item
              label={SCHEMAS.FIELD_MODAL.FIELD_NAME_LABEL}
              name="name"
              rules={[
                { required: true, message: SCHEMAS.FIELD_MODAL.FIELD_NAME_REQUIRED },
                { pattern: /^[a-z][a-z0-9_]*$/, message: SCHEMAS.FIELD_MODAL.FIELD_NAME_PATTERN },
              ]}
              tooltip={SCHEMAS.FIELD_MODAL.FIELD_NAME_TOOLTIP}
            >
              <Input placeholder="e.g. invoice_number" disabled={!!initial?.name} />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item
              label={SCHEMAS.FIELD_MODAL.TYPE_LABEL}
              name="type"
              rules={[{ required: true }]}
            >
              <Select options={FIELD_TYPES} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="required" valuePropName="checked">
          <Checkbox>
            <Text strong>{SCHEMAS.FIELD_MODAL.REQUIRED_LABEL}</Text>{" "}
            <Text type="secondary" className="u-fs-12">
              {SCHEMAS.FIELD_MODAL.REQUIRED_HINT}
            </Text>
          </Checkbox>
        </Form.Item>
        <Form.Item
          label={SCHEMAS.FIELD_MODAL.ALIASES_LABEL}
          name="aliases"
          tooltip={SCHEMAS.FIELD_MODAL.ALIASES_TOOLTIP}
        >
          <Select
            mode="tags"
            placeholder={SCHEMAS.FIELD_MODAL.ALIASES_PLACEHOLDER}
            tokenSeparators={[","]}
            className="u-w-100pct"
          />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              label="Extraction regex"
              name="regex"
              tooltip="If set, overrides alias matching; first capture group is used"
            >
              <Input placeholder="e.g. [A-Z]{2,4}-?\d{3,}" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label="Validation pattern"
              name="pattern"
              tooltip="Full-match regex checked during validation"
            >
              <Input placeholder="e.g. \d{4}-\d{2}-\d{2}" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}
