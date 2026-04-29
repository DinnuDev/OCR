import {
  ApartmentOutlined,
  CameraOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CrownOutlined,
  DashboardOutlined,
  DeleteOutlined,
  DeploymentUnitOutlined,
  EditOutlined,
  FileTextOutlined,
  KeyOutlined,
  LockOutlined,
  MailOutlined,
  PhoneOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyOutlined,
  SearchOutlined,
  SyncOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UnlockOutlined,
  UploadOutlined,
  UserAddOutlined,
  UserOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Avatar,
  Badge,
  Button,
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
  Upload,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../contexts/AuthContext.jsx";
import {
  createUser,
  deleteUser,
  listUsers,
  updateUser,
  syncFromFiles,
} from "../../services/adminService.js";
import "./AdminPanel.css";

const { Title, Text } = Typography;

// ── Static data ───────────────────────────────────────────────────────────────

const PAGE_ROUTES = [
  { key: "dashboard",  label: "Dashboard",     icon: <DashboardOutlined /> },
  { key: "upload",     label: "Upload",         icon: <UploadOutlined /> },
  { key: "documents",  label: "Documents",      icon: <FileTextOutlined /> },
  { key: "schemas",    label: "Schema Builder", icon: <ApartmentOutlined /> },
  { key: "rules",      label: "Rule Engine",    icon: <ThunderboltOutlined /> },
  { key: "workflows",  label: "Workflows",      icon: <DeploymentUnitOutlined /> },
];

const ROLE_DEFS = [
  {
    value: "admin",
    label: "Admin",
    description: "Full system access",
    icon: <CrownOutlined />,
    accentHex: "#ff4d4f",
  },
  {
    value: "user",
    label: "User",
    description: "Custom page access",
    icon: <TeamOutlined />,
    accentHex: "#1677ff",
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function roleColor(role) {
  return role === "admin" ? "volcano" : "geekblue";
}

function getInitials(displayName = "", firstName = "", lastName = "", username = "") {
  if (displayName) return displayName.substring(0, 2).toUpperCase();
  if (firstName && lastName) return `${firstName[0]}${lastName[0]}`.toUpperCase();
  if (firstName) return firstName.substring(0, 2).toUpperCase();
  if (username) return username.substring(0, 2).toUpperCase();
  return "?";
}

const AVATAR_PALETTE = [
  "#1677ff", "#52c41a", "#fa8c16", "#722ed1", "#13c2c2", "#eb2f96",
];
function avatarBg(str = "") {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h);
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionLabel({ icon, title }) {
  return (
    <div className="um-section">
      <span className="um-section-icon">{icon}</span>
      <span className="um-section-title">{title}</span>
    </div>
  );
}

function RoleSelector({ value = [], onChange, disabledValues = [] }) {
  const toggle = (v) => {
    if (disabledValues.includes(v)) return;
    const next = value.includes(v) ? value.filter((r) => r !== v) : [...value, v];
    onChange?.(next);
  };
  return (
    <div className="um-role-grid">
      {ROLE_DEFS.map((def) => {
        const selected = value.includes(def.value);
        const disabled = disabledValues.includes(def.value);
        return (
          <button
            key={def.value}
            type="button"
            className={`um-role-card${selected ? " selected" : ""}${disabled ? " disabled" : ""}`}
            style={{ "--accent": def.accentHex }}
            onClick={() => toggle(def.value)}
            disabled={disabled}
            aria-pressed={selected}
          >
            <span className="um-role-card-icon" style={{ color: def.accentHex }}>
              {def.icon}
            </span>
            <span className="um-role-card-body">
              <strong>{def.label}</strong>
              <em>{def.description}</em>
            </span>
            {selected && (
              <CheckCircleOutlined
                className="um-role-card-check"
                style={{ color: def.accentHex }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function PageAccessGrid({ value = [], onChange, disabled }) {
  const toggle = (key) => {
    if (disabled) return;
    const next = value.includes(key) ? value.filter((k) => k !== key) : [...value, key];
    onChange?.(next);
  };
  const allSelected = PAGE_ROUTES.every((r) => value.includes(r.key));
  const toggleAll   = () => onChange?.(allSelected ? [] : PAGE_ROUTES.map((r) => r.key));

  return (
    <div className={`um-pages-wrap${disabled ? " disabled" : ""}`}>
      <div className="um-pages-toolbar">
        <Text type="secondary" style={{ fontSize: 12 }}>
          {value.length} / {PAGE_ROUTES.length} pages selected
        </Text>
        <button
          type="button"
          className="um-pages-selectall"
          onClick={toggleAll}
          disabled={disabled}
        >
          {allSelected ? "Deselect all" : "Select all"}
        </button>
      </div>
      <div className="um-pages-grid">
        {PAGE_ROUTES.map((r) => {
          const checked = value.includes(r.key);
          return (
            <button
              key={r.key}
              type="button"
              className={`um-page-card${checked ? " checked" : ""}${disabled ? " disabled" : ""}`}
              onClick={() => toggle(r.key)}
              disabled={disabled}
              aria-pressed={checked}
            >
              <span className="um-page-card-icon">{r.icon}</span>
              <span className="um-page-card-label">{r.label}</span>
              {checked && <CheckCircleOutlined className="um-page-card-check" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Edit / Create modal ───────────────────────────────────────────────────────
function UserModal({ open, onClose, onSave, initialValues, currentUser, isNew }) {
  const [form] = Form.useForm();
  const [saving, setSaving]       = useState(false);
  const [avatarPreview, setAvatarPreview] = useState(null);

  const watchDisplay = Form.useWatch("display_name", form) ?? "";
  const watchFirst   = Form.useWatch("first_name",   form) ?? "";
  const watchLast    = Form.useWatch("last_name",     form) ?? "";
  const watchUser    = Form.useWatch("username",      form) ?? "";
  const watchRoles   = Form.useWatch("roles",         form) ?? [];

  const hasAdminRole = watchRoles.includes("admin");
  const hasUserRole  = watchRoles.includes("user");
  const isSelf       = initialValues?.username === currentUser;

  useEffect(() => {
    if (open) {
      form.resetFields();
      setAvatarPreview(initialValues?.avatar_data || null);
      form.setFieldsValue({
        username:     initialValues?.username     ?? "",
        display_name: initialValues?.display_name ?? "",
        first_name:   initialValues?.first_name   ?? "",
        last_name:    initialValues?.last_name     ?? "",
        email:        initialValues?.email         ?? "",
        phone:        initialValues?.phone         ?? "",
        roles:        initialValues?.roles         ?? ["user"],
        permissions:  initialValues?.permissions   ?? [],
        is_active:    initialValues?.is_active     ?? true,
        mfa_enabled:  initialValues?.mfa_enabled   ?? true,
        password: "",
      });
    }
  }, [open, initialValues, form]);

  // Only auto-clear permissions when switching to pure-admin (no user role)
  useEffect(() => {
    if (hasAdminRole && !hasUserRole) form.setFieldValue("permissions", []);
  }, [hasAdminRole, hasUserRole, form]);

  async function handleOk() {
    let values;
    try { values = await form.validateFields(); } catch { return; }
    setSaving(true);
    try {
      await onSave({ ...values, avatar_data: avatarPreview ?? "" });
      onClose();
    } catch (err) {
      message.error(err.message || "Failed to save user.");
    } finally {
      setSaving(false);
    }
  }

  // Convert a selected file to base64 and update preview
  function handleAvatarFile(file) {
    if (file.size > 600_000) {
      message.error("Image too large — max 600KB.");
      return false;
    }
    const reader = new FileReader();
    reader.onload = (e) => setAvatarPreview(e.target.result);
    reader.readAsDataURL(file);
    return false; // prevent Ant Design auto-upload
  }

  const displayLabel = watchDisplay || [watchFirst, watchLast].filter(Boolean).join(" ") || watchUser || "New User";
  const initials  = getInitials(watchDisplay, watchFirst, watchLast, watchUser);
  const bgColor   = avatarBg(watchUser || displayLabel);

  return (
    <Modal
      open={open}
      title={
        <div className="um-modal-title">
          <span className="um-modal-title-icon">
            {isNew ? <UserAddOutlined /> : <EditOutlined />}
          </span>
          {isNew ? "Create New User" : "Edit User"}
        </div>
      }
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={saving}
      okText={isNew ? "Create User" : "Save Changes"}
      cancelText="Cancel"
      destroyOnHidden
      width={660}
      styles={{
        body: { padding: "0 24px 20px", maxHeight: "76vh", overflowY: "auto" },
        header: { paddingBottom: 14, borderBottom: "1px solid #f0f0f0" },
      }}
    >
      {/* ── Profile hero ── */}
      <div className="um-hero">
        <Tag className="um-hero-badge" color={isNew ? "processing" : "warning"} style={{ margin: 0 }}>
          {isNew ? "New" : "Edit"}
        </Tag>
        <Upload accept="image/*" showUploadList={false} beforeUpload={handleAvatarFile}>
          <Tooltip title="Click to upload a profile photo">
            <div className="um-avatar-wrap">
              {avatarPreview
                ? <Avatar size={76} src={avatarPreview} />
                : <Avatar size={76} style={{ backgroundColor: bgColor, fontSize: 28, fontWeight: 700 }}>{initials}</Avatar>
              }
              <div className="um-avatar-overlay"><CameraOutlined /></div>
            </div>
          </Tooltip>
        </Upload>
        {avatarPreview && (
          <button type="button" className="um-hero-remove" onClick={() => setAvatarPreview(null)}>
            Remove photo
          </button>
        )}
        <Text strong className="um-hero-name">{displayLabel}</Text>
        {watchUser && (
          <Text type="secondary" className="um-hero-sub">
            {watchUser.includes("@") ? watchUser : `@${watchUser}`}
          </Text>
        )}
        <div className="um-hero-roles">
          {watchRoles.length > 0
            ? watchRoles.map((r) => (
                <Tag key={r} color={roleColor(r)} style={{ fontSize: 11, margin: 0 }}>{r}</Tag>
              ))
            : <Text type="secondary" style={{ fontSize: 11 }}>No role assigned</Text>
          }
        </div>
      </div>

      <Form form={form} layout="vertical" requiredMark="optional" className="user-form">

        {/* ── Account ── */}
        <SectionLabel icon={<KeyOutlined />} title="Account" />
        <Row gutter={12}>
          <Col span={isNew ? 12 : 24}>
            <Form.Item
              name="username"
              label="Username"
              rules={[
                { required: true, message: "Required." },
                { min: 3, message: "Minimum 3 characters." },
                { pattern: /^[a-zA-Z0-9._%+@-]+$/, message: "Letters, numbers, . _ - @ only." },
              ]}
            >
              <Input prefix={<UserOutlined />} disabled={!isNew} autoComplete="off" placeholder="e.g. jane.doe or jane@example.com" />
            </Form.Item>
          </Col>
          {isNew && (
            <Col span={12}>
              <Form.Item
                name="password"
                label="Password"
                rules={[
                  { required: true, message: "Required." },
                  { min: 8, message: "Minimum 8 characters." },
                ]}
              >
                <Input.Password prefix={<KeyOutlined />} autoComplete="new-password" placeholder="Min 8 characters" />
              </Form.Item>
            </Col>
          )}
        </Row>
        {!isNew && (
          <Form.Item
            name="password"
            label="New Password"
            rules={[{ min: 8, message: "Minimum 8 characters." }]}
            extra="Leave blank to keep the current password."
          >
            <Input.Password prefix={<KeyOutlined />} autoComplete="new-password" placeholder="Leave blank to keep current" />
          </Form.Item>
        )}

        {/* ── Personal Information ── */}
        <SectionLabel icon={<UserOutlined />} title="Personal Information" />
        <Form.Item
          name="display_name"
          label="Display Name"
          extra="Shown as avatar label and in the sidebar. Defaults to First + Last name."
        >
          <Input prefix={<UserOutlined />} placeholder="e.g. Jane Doe" autoComplete="nickname" />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="first_name" label="First Name">
              <Input placeholder="First name" autoComplete="given-name" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="last_name" label="Last Name">
              <Input placeholder="Last name" autoComplete="family-name" />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="email"
              label="Email Address"
              rules={[{ type: "email", message: "Enter a valid email address." }]}
            >
              <Input prefix={<MailOutlined />} placeholder="user@example.com" autoComplete="email" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="phone" label="Phone Number">
              <Input prefix={<PhoneOutlined />} placeholder="+1 555 000 0000" autoComplete="tel" />
            </Form.Item>
          </Col>
        </Row>

        {/* ── Access & Permissions ── */}
        <SectionLabel icon={<SafetyOutlined />} title="Access & Permissions" />
        <Form.Item name="roles" label="Role">
          <RoleSelector disabledValues={isSelf && watchRoles.includes("admin") ? ["admin"] : []} />
        </Form.Item>

        {hasAdminRole && (
          <Alert
            type="success"
            showIcon
            icon={<CrownOutlined />}
            message="Admin — Full System Access"
            description={
              hasUserRole
                ? "In admin mode: unrestricted access to all pages. Configure page access below for user mode."
                : "Admins have unrestricted access to all pages and features."
            }
            style={{ marginBottom: 12, borderRadius: 8 }}
          />
        )}

        {(hasUserRole || !hasAdminRole) && (
          <Form.Item
            name="permissions"
            label={
              <Space size={4}>
                Page Access
                {hasAdminRole && hasUserRole && (
                  <Tag color="blue" style={{ fontSize: 10 }}>User mode only</Tag>
                )}
                {!hasAdminRole && (
                  <Text type="secondary" style={{ fontSize: 11 }}>— select which pages this user can visit</Text>
                )}
              </Space>
            }
          >
            <PageAccessGrid />
          </Form.Item>
        )}

        {/* ── Account Status ── */}
        <SectionLabel icon={<UnlockOutlined />} title="Account Status" />
        <div className="um-status-row">
          <div className="um-status-label">
            <Text strong>{isSelf ? "Your Account" : "Account Active"}</Text>
            <Text type="secondary" style={{ fontSize: 12, display: "block" }}>
              {isSelf ? "You cannot deactivate your own account." : "Inactive users cannot sign in."}
            </Text>
          </div>
          <Form.Item name="is_active" valuePropName="checked" style={{ margin: 0 }}>
            <Switch checkedChildren="Active" unCheckedChildren="Inactive" disabled={isSelf} />
          </Form.Item>
        </div>

        <div className="um-status-row" style={{ marginTop: 10 }}>
          <div className="um-status-label">
            <Text strong>Multi-Factor Authentication</Text>
            <Text type="secondary" style={{ fontSize: 12, display: "block" }}>
              When disabled this user can log in with password only.
            </Text>
          </div>
          <Form.Item name="mfa_enabled" valuePropName="checked" style={{ margin: 0 }}>
            <Switch checkedChildren="Required" unCheckedChildren="Off" />
          </Form.Item>
        </div>

      </Form>
    </Modal>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────
export default function AdminPanel() {
  const { user, token } = useAuth();
  const [users, setUsers]           = useState([]);
  const [loading, setLoading]       = useState(false);
  const [modalOpen, setModalOpen]   = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [search, setSearch]         = useState("");

  async function load() {
    setLoading(true);
    try {
      setUsers(await listUsers(token));
    } catch (err) {
      message.error(err.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSyncData() {
    const hide = message.loading("Syncing schemas, rules, and workflows from JSON files...", 0);
    try {
      const result = await syncFromFiles(token);
      hide();
      
      if (result.success) {
        message.success(
          `Synced successfully! Schemas: ${result.stats.schemas_synced}, Rules: ${result.stats.rules_synced}, Workflows: ${result.stats.workflows_synced}`,
          5
        );
      } else {
        message.warning(
          `Sync completed with errors: ${result.stats.errors.join(", ")}`,
          8
        );
      }
    } catch (err) {
      hide();
      message.error(err.message || "Failed to sync data from JSON files.");
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    if (!search.trim()) return users;
    const q = search.toLowerCase();
    return users.filter(
      (u) =>
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.display_name?.toLowerCase().includes(q) ||
        u.first_name?.toLowerCase().includes(q) ||
        u.last_name?.toLowerCase().includes(q)
    );
  }, [users, search]);

  function openCreate() { setEditTarget(null); setModalOpen(true); }
  function openEdit(record) { setEditTarget(record); setModalOpen(true); }

  async function handleSave(values) {
    const isNew = !editTarget;
    const profile = {
      display_name: values.display_name ?? "",
      first_name:   values.first_name   ?? "",
      last_name:    values.last_name     ?? "",
      email:        values.email         ?? "",
      phone:        values.phone         ?? "",
      avatar_data:  values.avatar_data   ?? "",
    };
    if (isNew) {
      await createUser(token, {
        username:    values.username,
        password:    values.password,
        roles:       values.roles ?? ["user"],
        permissions: values.permissions ?? [],
        is_active:   values.is_active ?? true,
        mfa_enabled: values.mfa_enabled ?? true,
        ...profile,
      });
      message.success(`User "${values.username}" created.`);
    } else {
      const updates = { ...profile };
      if (values.password) updates.password = values.password;
      updates.roles       = values.roles ?? ["user"];
      updates.permissions = values.permissions ?? [];
      updates.is_active   = values.is_active ?? true;
      updates.mfa_enabled = values.mfa_enabled ?? true;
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
      message.success(`${record.username} ${record.is_active ? "deactivated" : "activated"}.`);
      await load();
    } catch (err) {
      message.error(err.message || "Update failed.");
    }
  }

  const columns = [
    {
      title: "User",
      key: "user",
      width: 210,
      render: (_, rec) => {
        const initials = getInitials(rec.display_name, rec.first_name, rec.last_name, rec.username);
        const fullName = rec.display_name || [rec.first_name, rec.last_name].filter(Boolean).join(" ");
        return (
          <Space size={10} align="start">
            <Avatar
              size={34}
              src={rec.avatar_data || undefined}
              style={{ backgroundColor: avatarBg(rec.username), fontSize: 13, fontWeight: 700, flexShrink: 0 }}
            >
              {initials}
            </Avatar>
            <div className="ap-user-cell">
              <Text strong style={{ fontSize: 13 }}>{fullName || rec.username}</Text>
              {fullName && (
                <Text type="secondary" style={{ fontSize: 11, display: "block" }}>
                  {rec.username?.includes("@") ? rec.username : `@${rec.username}`}
                </Text>
              )}
              {rec.username === user?.username && (
                <Tag color="green" style={{ fontSize: 10, marginTop: 2 }}>You</Tag>
              )}
            </div>
          </Space>
        );
      },
    },
    {
      title: "Contact",
      key: "contact",
      responsive: ["lg", "xl", "xxl"],
      render: (_, rec) => (
        <div className="ap-contact-cell">
          {rec.email && <span><MailOutlined className="ap-contact-icon" />{rec.email}</span>}
          {rec.phone && <span><PhoneOutlined className="ap-contact-icon" />{rec.phone}</span>}
          {!rec.email && !rec.phone && <Text type="secondary">—</Text>}
        </div>
      ),
    },
    {
      title: "Roles",
      dataIndex: "roles",
      key: "roles",
      responsive: ["sm", "md", "lg", "xl", "xxl"],
      render: (roles) =>
        (roles ?? []).map((r) => (
          <Tag key={r} color={roleColor(r)} icon={r === "admin" ? <CrownOutlined /> : <TeamOutlined />} style={{ marginBottom: 2 }}>
            {r}
          </Tag>
        )),
    },
    {
      title: "Page Access",
      key: "perms",
      responsive: ["md", "lg", "xl", "xxl"],
      render: (_, rec) => {
        if ((rec.roles ?? []).includes("admin"))
          return <Tag color="volcano" icon={<CrownOutlined />}>Full access</Tag>;
        const n = rec.permissions?.length ?? 0;
        if (!n) return <Text type="secondary" style={{ fontSize: 12 }}>None</Text>;
        return (
          <Tooltip title={rec.permissions.join(", ")}>
            <Tag>{n} page{n !== 1 ? "s" : ""}</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: "MFA",
      dataIndex: "mfa_enabled",
      key: "mfa_enabled",
      align: "center",
      responsive: ["sm", "md", "lg", "xl", "xxl"],
      render: (v) => <Badge status={v ? "success" : "default"} text={v ? "On" : "Off"} />,
    },
    {
      title: "Status",
      key: "is_active",
      align: "center",
      render: (_, rec) => (
        <Tooltip title={rec.username === user?.username ? "Cannot deactivate yourself" : ""}>
          <Switch
            checked={rec.is_active}
            checkedChildren={<UnlockOutlined />}
            unCheckedChildren={<LockOutlined />}
            disabled={rec.username === user?.username}
            onChange={() => handleToggleActive(rec)}
            size="small"
          />
        </Tooltip>
      ),
    },
    {
      title: "Joined",
      dataIndex: "created_at",
      key: "created_at",
      responsive: ["lg", "xl", "xxl"],
      render: (v) => (v ? new Date(v).toLocaleDateString() : "—"),
    },
    {
      title: "",
      key: "actions",
      align: "right",
      width: 80,
      render: (_, rec) => (
        <Space size={4}>
          <Tooltip title="Edit">
            <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(rec)} />
          </Tooltip>
          <Tooltip title={rec.username === user?.username ? "Cannot delete yourself" : "Delete"}>
            <Popconfirm
              title={`Delete "${rec.username}"?`}
              description="This action cannot be undone."
              okText="Delete"
              okType="danger"
              onConfirm={() => handleDelete(rec.username)}
              disabled={rec.username === user?.username}
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                disabled={rec.username === user?.username}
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
          <Title level={4} style={{ margin: 0 }}>User Management</Title>
          <Tag color="blue" style={{ marginLeft: 4 }}>
            {users.length} user{users.length !== 1 ? "s" : ""}
          </Tag>
        </Space>
        <Space wrap>
          <Input
            prefix={<SearchOutlined />}
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 230 }}
          />
          <Tooltip title="Reload schemas, rules, and workflows from JSON files">
            <Button icon={<SyncOutlined />} onClick={handleSyncData}>
              Sync Data
            </Button>
          </Tooltip>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
            Refresh
          </Button>
          <Button type="primary" icon={<UserAddOutlined />} onClick={openCreate}>
            Add User
          </Button>
        </Space>
      </div>

      <Divider style={{ margin: "12px 0" }} />

      <Divider style={{ margin: "12px 0" }} />

      <Table
        dataSource={filtered}
        columns={columns}
        rowKey="username"
        loading={loading}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        size="middle"
        scroll={{ x: "max-content" }}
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
