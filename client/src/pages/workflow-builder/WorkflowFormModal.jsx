import { EditOutlined, PlusOutlined, SaveOutlined } from "@ant-design/icons";
import { Button, Form, Input, Modal, Switch } from "antd";
import { ModalTitle } from "../../components/common";

export default function WorkflowFormModal({ open, editingWf, form, onOk, onCancel }) {
  return (
    <Modal
      title={
        <ModalTitle
          icon={editingWf ? <EditOutlined /> : <PlusOutlined />}
          iconClass={editingWf ? "warning" : "success"}
          title={editingWf ? "Edit Workflow" : "New Workflow"}
        />
      }
      open={open}
      onOk={onOk}
      onCancel={onCancel}
      okText={editingWf ? "Update" : "Create"}
      okButtonProps={{ icon: <SaveOutlined /> }}
      width={520}
    >
      <Form form={form} layout="vertical" className="u-mt-16">
        <Form.Item
          label="Name"
          name="name"
          rules={[{ required: true, message: "Enter a name" }]}
        >
          <Input />
        </Form.Item>
        <Form.Item
          label="Short code"
          name="code"
          extra="25 characters shown as a badge in the sidebar (e.g. INV, LN, HR). Auto-generated if blank."
        >
          <Input
            maxLength={5}
            placeholder="Auto"
            style={{ width: 100, textTransform: "uppercase" }}
            onChange={(e) => form.setFieldValue("code", e.target.value.toUpperCase())}
          />
        </Form.Item>
        <Form.Item label="Document type" name="document_type">
          <Input placeholder="e.g. invoice, loan_application" />
        </Form.Item>
        <Form.Item label="Active" name="is_active" valuePropName="checked" initialValue={true}>
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  );
}
