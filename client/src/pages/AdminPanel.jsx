import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  KeyOutlined,
  LockOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyOutlined,
  TeamOutlined,
  UnlockOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import {
  Badge,
  Button,
  Checkbox,
  Col,
  Divider,
  Form,
  Input,
  message,
  Modal,
  Popconfirm,
  Row,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext.jsx";
import {
  createUser,
  deleteUser,
  listUsers,
  updateUser,
} from "../services/adminService.js";
import "./AdminPanel.css";

const { Title, Text } = Typography;

const ALL_ROUTE_KEYS = [
  { key: "dashboard",  label: "Dashboard" },
  { key: "upload",     label: "Upload" },
  { key: "documents",  label: "Documents" },
  { key: "schemas",    label: "Schema Builder" },
  { key: "rules",      label: "Rule Engine" },
  { key: "workflows",  label: "Workflows" },
];

const AVAILABLE_ROLES = ["admin", "user"];

// ── Helper ────────────────────────────────────────────────────────────────────
function roleColor(role) {
  return role === "admin" ? "volcano" : "geekblue";
}

// ── Edit / Create modal ───────────────────────────────────────────────────────
function UserModal({ open, onClose, onSave, initialValues, currentUser, isNew }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      form.resetFields();
      if (initialValues) {
        form.setFieldsValue({
          username: initialValues.username,
          roles: initialValues.roles ?? ["user"],
          permissions: initialValues.permissions ?? [],
          is_active: initialValues.is_active ?? true,
          password: "",
        });
      }
    }
  }, [open, initialValues, form]);

  async function handleOk() {
    let values;
    try { values = await form.validateFields(); } catch { return; }
    setSaving(true);
    try {
      await onSave(values);
      onClose();
    } catch (err) {
      message.error(err.message || "Failed to save user.");
    } finally {
      setSaving(false);
    }
  }

  const isSelf = initialValues?.username === currentUser;

  return (
    <Modal
      open={open}
      title={
        <Space>
          {isNew ? <UserAddOutlined /> : <EditOutlined />}
          {isNew ? "Create User" : `Edit — ${initialValues?.username}`}
        </Space>
      }
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={saving}
      okText={isNew ? "Create" : "Save"}
      destroyOnClose
      width={540}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 8 }}>
        {/* Username — only editable when creating */}
        <Form.Item
          name="username"
          label="Username"
          rules={[
            { required: true, message: "Username is required." },
            { min: 3, message: "At least 3 characters." },
          ]}
        >
          <Input prefix={<TeamOutlined />} disabled={!isNew} autoComplete="off" />
        </Form.Item>

        {/* Password */}
        <Form.Item
          name="password"
          label={isNew ? "Password" : "New Password (leave blank to keep)"}
          rules={
            isNew
              ? [
                  { required: true, message: "Password is required." },
                  { min: 8, message: "At least 8 characters." },
                ]
              : [{ min: 8, message: "At least 8 characters.", warningOnly: false }]
          }
        >
          <Input.Password prefix={<KeyOutlined />} autoComplete="new-password" />
        </Form.Item>

        {/* Roles */}
        <Form.Item name="roles" label="Roles">
          <Checkbox.Group>
            <Row gutter={[16, 8]}>
              {AVAILABLE_ROLES.map((r) => (
                <Col key={r}>
                  <Checkbox value={r} disabled={r === "admin" && isSelf}>
                    <Tag color={roleColor(r)}>{r}</Tag>
                  </Checkbox>
                </Col>
              ))}
            </Row>
          </Checkbox.Group>
        </Form.Item>

        {/* Page permissions */}
        <Form.Item
          name="permissions"
          label={
            <Space>
              <SafetyOutlined />
              Page Permissions
              <Text type="secondary" style={{ fontSize: 11 }}>
                (only used when role = user)
              </Text>
            </Space>
          }
        >
          <Checkbox.Group>
            <Row gutter={[16, 8]}>
              {ALL_ROUTE_KEYS.map((r) => (
                <Col key={r.key} span={12}>
                  <Checkbox value={r.key}>{r.label}</Checkbox>
                </Col>
              ))}
            </Row>
          </Checkbox.Group>
        </Form.Item>

        {/* Active toggle */}
        <Form.Item name="is_active" label="Account Active" valuePropName="checked">
          <Switch
            checkedChildren={<CheckCircleOutlined />}
            unCheckedChildren={<CloseCircleOutlined />}
            disabled={isSelf}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────
export default function AdminPanel() {
  const { user, token } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const data = await listUsers(token);
      setUsers(data);
    } catch (err) {
      message.error(err.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function openCreate() {
    setEditTarget(null);
    setModalOpen(true);
  }

  function openEdit(record) {
    setEditTarget(record);
    setModalOpen(true);
  }

  async function handleSave(values) {
    const isNew = !editTarget;
    if (isNew) {
      await createUser(token, {
        username: values.username,
        password: values.password,
        roles: values.roles ?? ["user"],
        permissions: values.permissions ?? [],
        is_active: values.is_active ?? true,
      });
      message.success(`User "${values.username}" created.`);
    } else {
      const updates = {};
      if (values.password) updates.password = values.password;
      updates.roles = values.roles ?? ["user"];
      updates.permissions = values.permissions ?? [];
      updates.is_active = values.is_active ?? true;
      await updateUser(token, editTarget.username, updates);
      message.success(`User "${editTarget.username}" updated.`);
    }
    await load();
  }

  async function handleDelete(username) {
    try {
      await deleteUser(token, username);
      message.success(`User "${username}" deleted.`);
      await load();
    } catch (err) {
      message.error(err.message || "Delete failed.");
    }
  }

  async function handleToggleActive(record) {
    try {
      await updateUser(token, record.username, { is_active: !record.is_active });
      message.success(
        `${record.username} ${record.is_active ? "deactivated" : "activated"}.`
      );
      await load();
    } catch (err) {
      message.error(err.message || "Update failed.");
    }
  }

  const columns = [
    {
      title: "Username",
      dataIndex: "username",
      key: "username",
      render: (name) => (
        <Space>
          <TeamOutlined />
          <Text strong>{name}</Text>
          {name === user?.username && (
            <Tag color="green" style={{ fontSize: 11 }}>
              You
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: "Roles",
      dataIndex: "roles",
      key: "roles",
      render: (roles) =>
        (roles ?? []).map((r) => (
          <Tag key={r} color={roleColor(r)} icon={r === "admin" ? <LockOutlined /> : <TeamOutlined />}>
            {r}
          </Tag>
        )),
    },
    {
      title: "Permissions",
      dataIndex: "permissions",
      key: "permissions",
      render: (perms) => {
        if (!perms?.length) return <Text type="secondary">—</Text>;
        const shown = perms.slice(0, 3);
        const rest = perms.length - shown.length;
        return (
          <Space size={4} wrap>
            {shown.map((p) => (
              <Tag key={p} icon={<SafetyOutlined />} style={{ fontSize: 11 }}>
                {p}
              </Tag>
            ))}
            {rest > 0 && <Tag style={{ fontSize: 11 }}>+{rest} more</Tag>}
          </Space>
        );
      },
    },
    {
      title: "MFA",
      dataIndex: "mfa_enabled",
      key: "mfa_enabled",
      align: "center",
      render: (v) =>
        v ? (
          <Badge status="success" text="On" />
        ) : (
          <Badge status="default" text="Off" />
        ),
    },
    {
      title: "Active",
      key: "is_active",
      align: "center",
      render: (_, record) => (
        <Tooltip title={record.username === user?.username ? "Cannot deactivate yourself" : ""}>
          <Switch
            checked={record.is_active}
            checkedChildren={<UnlockOutlined />}
            unCheckedChildren={<LockOutlined />}
            disabled={record.username === user?.username}
            onChange={() => handleToggleActive(record)}
            size="small"
          />
        </Tooltip>
      ),
    },
    {
      title: "Created",
      dataIndex: "created_at",
      key: "created_at",
      render: (v) => (v ? new Date(v).toLocaleDateString() : "—"),
    },
    {
      title: "Actions",
      key: "actions",
      align: "right",
      render: (_, record) => (
        <Space>
          <Tooltip title="Edit">
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => openEdit(record)}
            />
          </Tooltip>
          <Tooltip title={record.username === user?.username ? "Cannot delete yourself" : "Delete"}>
            <Popconfirm
              title={`Delete user "${record.username}"?`}
              description="This cannot be undone."
              okText="Delete"
              okType="danger"
              onConfirm={() => handleDelete(record.username)}
              disabled={record.username === user?.username}
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                disabled={record.username === user?.username}
              />
            </Popconfirm>
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div className="admin-panel">
      <div className="admin-panel-header">
        <Space align="center">
          <LockOutlined className="admin-panel-icon" />
          <Title level={4} style={{ margin: 0 }}>
            Admin Panel
          </Title>
        </Space>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            Add User
          </Button>
        </Space>
      </div>

      <Divider style={{ margin: "12px 0" }} />

      <Table
        dataSource={users}
        columns={columns}
        rowKey="username"
        loading={loading}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        size="middle"
      />

      <UserModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialValues={editTarget}
        currentUser={user?.username}
        isNew={!editTarget}
      />
    </div>
  );
}
