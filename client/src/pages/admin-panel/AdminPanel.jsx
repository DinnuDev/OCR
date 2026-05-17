import {
  ApartmentOutlined,
  ApiOutlined,
  CameraOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CrownOutlined,
  DashboardOutlined,
  DeleteOutlined,
  DeploymentUnitOutlined,
  EditOutlined,
  FileTextOutlined,
  GlobalOutlined,
  KeyOutlined,
  LinkOutlined,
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
  Tabs,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext.jsx";
import {
  createUser,
  deleteUser,
  listUsers,
  updateUser,
  syncFromFiles,
} from "../../services/adminService.js";
import {
  createInvite,
  getAdminSessions,
  adminRevokeSession,
  getTenantBranding,
  updateTenantBranding,
} from "../../services/authService.js";
import { ADMIN } from "../../constants/labels.js";
import "./AdminPanel.css";

const { Title, Text } = Typography;

// ── Static data ───────────────────────────────────────────────────────────────

const PAGE_ROUTES = [
  { key: "dashboard",  label: ADMIN.PAGE_ROUTES.DASHBOARD,     icon: <DashboardOutlined /> },
  { key: "upload",     label: ADMIN.PAGE_ROUTES.UPLOAD,        icon: <UploadOutlined /> },
  { key: "documents",  label: ADMIN.PAGE_ROUTES.DOCUMENTS,     icon: <FileTextOutlined /> },
  { key: "schemas",    label: ADMIN.PAGE_ROUTES.SCHEMAS,       icon: <ApartmentOutlined /> },
  { key: "rules",      label: ADMIN.PAGE_ROUTES.RULES,         icon: <ThunderboltOutlined /> },
  { key: "workflows",  label: ADMIN.PAGE_ROUTES.WORKFLOWS,     icon: <DeploymentUnitOutlined /> },
];

const ROLE_DEFS = [
  {
    value: "admin",
    label: ADMIN.ROLES.ADMIN.LABEL,
    description: ADMIN.ROLES.ADMIN.DESCRIPTION,
    icon: <CrownOutlined />,
    accentHex: "#ff4d4f",
  },
  {
    value: "user",
    label: ADMIN.ROLES.USER.LABEL,
    description: ADMIN.ROLES.USER.DESCRIPTION,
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
          {ADMIN.MODAL.FIELDS.PAGE_ACCESS_SELECTED(value.length, PAGE_ROUTES.length)}
        </Text>
        <button
          type="button"
          className="um-pages-selectall"
          onClick={toggleAll}
          disabled={disabled}
        >
          {allSelected ? ADMIN.MODAL.FIELDS.DESELECT_ALL_BTN : ADMIN.MODAL.FIELDS.SELECT_ALL_BTN}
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
      message.error(err.message || ADMIN.SAVE_ERROR);
    } finally {
      setSaving(false);
    }
  }

  // Convert a selected file to base64 and update preview
  function handleAvatarFile(file) {
    if (file.size > 600_000) {
      message.error(ADMIN.AVATAR_TOO_LARGE);
      return false;
    }
    const reader = new FileReader();
    reader.onload = (e) => setAvatarPreview(e.target.result);
    reader.readAsDataURL(file);
    return false; // prevent Ant Design auto-upload
  }

  const displayLabel = watchDisplay || [watchFirst, watchLast].filter(Boolean).join(" ") || watchUser || ADMIN.MODAL.NEW_USER_FALLBACK;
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
          {isNew ? ADMIN.MODAL.NEW_TITLE : ADMIN.MODAL.EDIT_TITLE}
        </div>
      }
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={saving}
      okText={isNew ? ADMIN.MODAL.CREATE_BTN : ADMIN.MODAL.SAVE_BTN}
      cancelText={ADMIN.MODAL.CANCEL_BTN}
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
          {isNew ? ADMIN.MODAL.NEW_BADGE : ADMIN.MODAL.EDIT_BADGE}
        </Tag>
        <Upload accept="image/*" showUploadList={false} beforeUpload={handleAvatarFile}>
          <Tooltip title={ADMIN.MODAL.UPLOAD_AVATAR_TOOLTIP}>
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
            {ADMIN.MODAL.REMOVE_PHOTO_BTN}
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
            : <Text type="secondary" style={{ fontSize: 11 }}>{ADMIN.MODAL.NO_ROLE_ASSIGNED}</Text>
          }
        </div>
      </div>

      <Form form={form} layout="vertical" requiredMark="optional" className="user-form">

        {/* ── Account ── */}
        <SectionLabel icon={<KeyOutlined />} title={ADMIN.MODAL.SECTIONS.ACCOUNT} />
        <Row gutter={12}>
          <Col span={isNew ? 12 : 24}>
            <Form.Item
              name="username"
              label={ADMIN.MODAL.FIELDS.USERNAME}
              rules={[
                { required: true, message: ADMIN.MODAL.FIELDS.USERNAME_REQUIRED },
                { min: 3, message: ADMIN.MODAL.FIELDS.USERNAME_MIN },
                { pattern: /^[a-zA-Z0-9._%+@-]+$/, message: ADMIN.MODAL.FIELDS.USERNAME_PATTERN },
              ]}
            >
              <Input prefix={<UserOutlined />} autoComplete="off" placeholder={ADMIN.MODAL.FIELDS.USERNAME_PLACEHOLDER} />
            </Form.Item>
          </Col>
          {isNew && (
            <Col span={12}>
              <Form.Item
                name="password"
                label={ADMIN.MODAL.FIELDS.PASSWORD}
                rules={[
                  { required: true, message: ADMIN.MODAL.FIELDS.PASSWORD_REQUIRED },
                  { min: 8, message: ADMIN.MODAL.FIELDS.PASSWORD_MIN },
                ]}
              >
                <Input.Password prefix={<KeyOutlined />} autoComplete="new-password" placeholder={ADMIN.MODAL.FIELDS.PASSWORD_PLACEHOLDER} />
              </Form.Item>
            </Col>
          )}
        </Row>
        {!isNew && (
          <Form.Item
            name="password"
            label={ADMIN.MODAL.FIELDS.NEW_PASSWORD}
            rules={[{ min: 8, message: ADMIN.MODAL.FIELDS.PASSWORD_MIN }]}
            extra={ADMIN.MODAL.FIELDS.NEW_PASSWORD_HINT}
          >
            <Input.Password prefix={<KeyOutlined />} autoComplete="new-password" placeholder={ADMIN.MODAL.FIELDS.NEW_PASSWORD_PLACEHOLDER} />
          </Form.Item>
        )}

        {/* ── Personal Information ── */}
        <SectionLabel icon={<UserOutlined />} title={ADMIN.MODAL.SECTIONS.PERSONAL} />
        <Form.Item
          name="display_name"
          label={ADMIN.MODAL.FIELDS.DISPLAY_NAME}
          extra={ADMIN.MODAL.FIELDS.DISPLAY_NAME_HINT}
        >
          <Input prefix={<UserOutlined />} placeholder={ADMIN.MODAL.FIELDS.DISPLAY_NAME_PLACEHOLDER} autoComplete="nickname" />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="first_name" label={ADMIN.MODAL.FIELDS.FIRST_NAME}>
              <Input placeholder={ADMIN.MODAL.FIELDS.FIRST_NAME_PLACEHOLDER} autoComplete="given-name" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="last_name" label={ADMIN.MODAL.FIELDS.LAST_NAME}>
              <Input placeholder={ADMIN.MODAL.FIELDS.LAST_NAME_PLACEHOLDER} autoComplete="family-name" />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="email"
              label={ADMIN.MODAL.FIELDS.EMAIL}
              rules={[{ type: "email", message: ADMIN.MODAL.FIELDS.EMAIL_INVALID }]}
            >
              <Input prefix={<MailOutlined />} placeholder={ADMIN.MODAL.FIELDS.EMAIL_PLACEHOLDER} autoComplete="email" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="phone" label={ADMIN.MODAL.FIELDS.PHONE}>
              <Input prefix={<PhoneOutlined />} placeholder={ADMIN.MODAL.FIELDS.PHONE_PLACEHOLDER} autoComplete="tel" />
            </Form.Item>
          </Col>
        </Row>

        {/* ── Access & Permissions ── */}
        <SectionLabel icon={<SafetyOutlined />} title={ADMIN.MODAL.SECTIONS.ACCESS} />
        <Form.Item name="roles" label={ADMIN.MODAL.FIELDS.ROLE}>
          <RoleSelector disabledValues={isSelf && watchRoles.includes("admin") ? ["admin"] : []} />
        </Form.Item>

        {hasAdminRole && (
          <Alert
            type="success"
            showIcon
            icon={<CrownOutlined />}
            message={ADMIN.MODAL.ADMIN_ALERT.TITLE}
            description={
              hasUserRole
                ? ADMIN.MODAL.ADMIN_ALERT.DESC_BOTH_ROLES
                : ADMIN.MODAL.ADMIN_ALERT.DESC_ADMIN_ONLY
            }
            style={{ marginBottom: 12, borderRadius: 8 }}
          />
        )}

        {(hasUserRole || !hasAdminRole) && (
          <Form.Item
            name="permissions"
            label={
              <Space size={4}>
                {ADMIN.MODAL.FIELDS.PAGE_ACCESS}
                {hasAdminRole && hasUserRole && (
                  <Tag color="blue" style={{ fontSize: 10 }}>{ADMIN.MODAL.FIELDS.PAGE_ACCESS_USER_MODE_TAG}</Tag>
                )}
                {!hasAdminRole && (
                  <Text type="secondary" style={{ fontSize: 11 }}>{ADMIN.MODAL.FIELDS.PAGE_ACCESS_HINT}</Text>
                )}
              </Space>
            }
          >
            <PageAccessGrid />
          </Form.Item>
        )}

        {/* ── Account Status ── */}
        <SectionLabel icon={<UnlockOutlined />} title={ADMIN.MODAL.SECTIONS.STATUS} />
        <div className="um-status-row">
          <div className="um-status-label">
            <Text strong>{isSelf ? ADMIN.MODAL.FIELDS.ACCOUNT_STATUS_SELF : ADMIN.MODAL.FIELDS.ACCOUNT_STATUS}</Text>
            <Text type="secondary" style={{ fontSize: 12, display: "block" }}>
              {isSelf ? ADMIN.MODAL.FIELDS.ACCOUNT_STATUS_SELF_HINT : ADMIN.MODAL.FIELDS.ACCOUNT_STATUS_HINT}
            </Text>
          </div>
          <Form.Item name="is_active" valuePropName="checked" style={{ margin: 0 }}>
            <Switch checkedChildren={ADMIN.MODAL.FIELDS.ACTIVE} unCheckedChildren={ADMIN.MODAL.FIELDS.INACTIVE} disabled={isSelf} />
          </Form.Item>
        </div>

        <div className="um-status-row" style={{ marginTop: 10 }}>
          <div className="um-status-label">
            <Text strong>{ADMIN.MODAL.FIELDS.MFA}</Text>
            <Text type="secondary" style={{ fontSize: 12, display: "block" }}>
              {ADMIN.MODAL.FIELDS.MFA_HINT}
            </Text>
          </div>
          <Form.Item name="mfa_enabled" valuePropName="checked" style={{ margin: 0 }}>
            <Switch checkedChildren={ADMIN.MODAL.FIELDS.MFA_REQUIRED} unCheckedChildren={ADMIN.MODAL.FIELDS.MFA_OFF} />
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

  // Invite state
  const [inviteOpen, setInviteOpen]       = useState(false);
  const [inviteEmail, setInviteEmail]     = useState("");
  const [inviteRoles, setInviteRoles]     = useState(["user"]);
  const [inviteLink, setInviteLink]       = useState("");
  const [inviting, setInviting]           = useState(false);

  // Sessions state
  const [sessionsOpen, setSessionsOpen]   = useState(false);
  const [sessions, setSessions]           = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Branding state
  const [brandingOpen, setBrandingOpen]   = useState(false);
  const [branding, setBranding]           = useState({ logo_data: "", primary_color: "", app_name: "" });
  const [brandingSaving, setBrandingSaving] = useState(false);

  const isAdmin = user?.roles?.includes("admin");

  async function load() {
    setLoading(true);
    try {
      setUsers(await listUsers(token));
    } catch (err) {
      message.error(err.message || ADMIN.LOAD_ERROR);
    } finally {
      setLoading(false);
    }
  }

  async function handleSyncData() {
    const hide = message.loading(ADMIN.SYNC_LOADING, 0);
    try {
      const result = await syncFromFiles(token);
      hide();
      
      if (result.success) {
        message.success(
          ADMIN.SYNC_SUCCESS(result.stats.schemas_synced, result.stats.rules_synced, result.stats.workflows_synced),
          5
        );
      } else {
        message.warning(
          ADMIN.SYNC_ERROR_WITH_DETAILS(result.stats.errors.join(", ")),
          8
        );
      }
    } catch (err) {
      hide();
      message.error(err.message || ADMIN.SYNC_ERROR_GENERIC);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSendInvite() {
    if (!inviteEmail.trim()) { message.error("Email is required."); return; }
    setInviting(true);
    try {
      const res = await createInvite(token, { email: inviteEmail.trim(), roles: inviteRoles });
      const base = window.location.origin;
      setInviteLink(`${base}${res.invite_link}`);
      message.success("Invite link generated.");
    } catch (err) {
      message.error(err.message || "Failed to create invite.");
    } finally {
      setInviting(false);
    }
  }

  async function loadSessions() {
    setSessionsLoading(true);
    try {
      setSessions(await getAdminSessions(token));
    } catch (err) {
      message.error(err.message || "Failed to load sessions.");
    } finally {
      setSessionsLoading(false);
    }
  }

  async function handleRevokeSession(jti) {
    try {
      await adminRevokeSession(token, jti);
      setSessions((prev) => prev.filter((s) => s.jti !== jti));
      message.success("Session revoked.");
    } catch (err) {
      message.error(err.message || "Failed to revoke session.");
    }
  }

  async function loadBranding() {
    try {
      const b = await getTenantBranding(token);
      setBranding(b);
    } catch {
      // non-critical
    }
  }

  async function handleSaveBranding() {
    setBrandingSaving(true);
    try {
      await updateTenantBranding(token, branding);
      message.success("Branding saved.");
      setBrandingOpen(false);
    } catch (err) {
      message.error(err.message || "Failed to save branding.");
    } finally {
      setBrandingSaving(false);
    }
  }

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
      message.success(ADMIN.CREATE_SUCCESS(values.username));
    } else {
      const updates = { ...profile };
      if (values.password) updates.password = values.password;
      updates.roles       = values.roles ?? ["user"];
      updates.permissions = values.permissions ?? [];
      updates.is_active   = values.is_active ?? true;
      updates.mfa_enabled = values.mfa_enabled ?? true;
      await updateUser(token, editTarget.username, updates);
      message.success(ADMIN.UPDATE_SUCCESS(editTarget.username));
    }
    await load();
  }

  async function handleDelete(username) {
    try {
      await deleteUser(token, username);
      message.success(ADMIN.DELETE_SUCCESS(username));
      await load();
    } catch (err) {
      message.error(err.message || ADMIN.DELETE_ERROR);
    }
  }

  const columns = [
    {
      title: ADMIN.TABLE.USER,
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
                <Tag color="green" style={{ fontSize: 10, marginTop: 2 }}>{ADMIN.TABLE.YOU_TAG}</Tag>
              )}
            </div>
          </Space>
        );
      },
    },
    {
      title: ADMIN.TABLE.CONTACT,
      key: "contact",
      responsive: ["lg", "xl", "xxl"],
      render: (_, rec) => (
        <div className="ap-contact-cell">
          {rec.email && <span><MailOutlined className="ap-contact-icon" />{rec.email}</span>}
          {rec.phone && <span><PhoneOutlined className="ap-contact-icon" />{rec.phone}</span>}
          {!rec.email && !rec.phone && <Text type="secondary">{ADMIN.TABLE.NO_CONTACT}</Text>}
        </div>
      ),
    },
    {
      title: ADMIN.TABLE.ROLES,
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
      title: ADMIN.TABLE.PAGE_ACCESS,
      key: "perms",
      responsive: ["md", "lg", "xl", "xxl"],
      render: (_, rec) => {
        if ((rec.roles ?? []).includes("admin"))
          return <Tag color="volcano" icon={<CrownOutlined />}>{ADMIN.TABLE.FULL_ACCESS}</Tag>;
        const n = rec.permissions?.length ?? 0;
        if (!n) return <Text type="secondary" style={{ fontSize: 12 }}>{ADMIN.TABLE.NO_PAGES}</Text>;
        return (
          <Tooltip title={rec.permissions.join(", ")}>
            <Tag>{ADMIN.TABLE.PAGES_COUNT(n)}</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: ADMIN.TABLE.MFA,
      dataIndex: "mfa_enabled",
      key: "mfa_enabled",
      align: "center",
      responsive: ["sm", "md", "lg", "xl", "xxl"],
      render: (v) => <Badge status={v ? "success" : "default"} text={v ? ADMIN.TABLE.MFA_ON : ADMIN.TABLE.MFA_OFF} />,
    },
    {
      title: ADMIN.TABLE.STATUS,
      key: "is_active",
      align: "center",
      render: (_, rec) => (
        <Badge 
          status={rec.is_active ? "success" : "default"} 
          text={rec.is_active ? ADMIN.TABLE.MFA_ON : ADMIN.TABLE.MFA_OFF} 
        />
      ),
    },
    {
      title: ADMIN.TABLE.JOINED,
      dataIndex: "created_at",
      key: "created_at",
      responsive: ["lg", "xl", "xxl"],
      render: (v) => (v ? new Date(v).toLocaleDateString() : ADMIN.TABLE.NO_CONTACT),
    },
    {
      title: ADMIN.TABLE.ACTIONS,
      key: "actions",
      align: "right",
      width: 80,
      render: (_, rec) => (
        <Space size={4}>
          <Tooltip title={ADMIN.EDIT_TOOLTIP}>
            <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(rec)} />
          </Tooltip>
          <Tooltip title={rec.username === user?.username ? ADMIN.DELETE_SELF_TOOLTIP : ADMIN.DELETE_TOOLTIP}>
            <Popconfirm
              title={ADMIN.DELETE_CONFIRM_TITLE(rec.username)}
              description={ADMIN.DELETE_CONFIRM_DESC}
              okText={ADMIN.DELETE_BTN}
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

  const navigate = useNavigate();

  return (
    <div className="admin-panel">
      <div className="admin-panel-header">
        <Space align="center">
          <LockOutlined className="admin-panel-icon" />
          <Title level={4} style={{ margin: 0 }}>{ADMIN.TITLE}</Title>
          <Tag color="blue" style={{ marginLeft: 4 }}>
            {ADMIN.USER_COUNT(users.length)}
          </Tag>
        </Space>
        <Space wrap>
          <Input
            prefix={<SearchOutlined />}
            placeholder={ADMIN.SEARCH_PLACEHOLDER}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 230 }}
          />
          <Tooltip title={ADMIN.SYNC_DATA_TOOLTIP}>
            <Button icon={<SyncOutlined />} onClick={handleSyncData}>
              {ADMIN.SYNC_DATA_BTN}
            </Button>
          </Tooltip>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
            {ADMIN.REFRESH_BTN}
          </Button>
          <Button type="primary" icon={<UserAddOutlined />} onClick={openCreate}>
            {ADMIN.ADD_USER_BTN}
          </Button>
          {isAdmin && (
            <Tooltip title="Invite user by email link">
              <Button icon={<MailOutlined />} onClick={() => { setInviteLink(""); setInviteEmail(""); setInviteOpen(true); }}>
                Invite
              </Button>
            </Tooltip>
          )}
          {isAdmin && (
            <Tooltip title="Active sessions">
              <Button icon={<LockOutlined />} onClick={() => { loadSessions(); setSessionsOpen(true); }}>
                Sessions
              </Button>
            </Tooltip>
          )}
          {isAdmin && (
            <Tooltip title="Tenant branding">
              <Button icon={<GlobalOutlined />} onClick={() => { loadBranding(); setBrandingOpen(true); }}>
                Branding
              </Button>
            </Tooltip>
          )}
          <Button icon={<ApiOutlined />} onClick={() => navigate("/settings/llm")}>
            LLM Settings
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

      {/* ── Invite User Modal ── */}
      <Modal
        title={<span><MailOutlined style={{ marginRight: 8 }} />Invite User</span>}
        open={inviteOpen}
        onCancel={() => setInviteOpen(false)}
        footer={null}
        width={480}
      >
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          <Input
            prefix={<MailOutlined />}
            placeholder="Email address"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
          />
          <div>
            <div style={{ marginBottom: 4, fontSize: 13 }}>Role</div>
            <Space>
              {["admin", "user"].map((r) => (
                <Tag
                  key={r}
                  color={inviteRoles.includes(r) ? "blue" : "default"}
                  style={{ cursor: "pointer", userSelect: "none" }}
                  onClick={() =>
                    setInviteRoles((prev) =>
                      prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]
                    )
                  }
                >
                  {r}
                </Tag>
              ))}
            </Space>
          </div>
          <Button type="primary" icon={<MailOutlined />} loading={inviting} onClick={handleSendInvite} block>
            Generate Invite Link
          </Button>
          {inviteLink && (
            <div>
              <div style={{ marginBottom: 4, fontSize: 13 }}>Share this link:</div>
              <Input.TextArea
                value={inviteLink}
                readOnly
                rows={3}
                style={{ fontSize: 12 }}
              />
              <Button
                size="small"
                icon={<LinkOutlined />}
                style={{ marginTop: 6 }}
                onClick={() => { navigator.clipboard.writeText(inviteLink); message.success("Copied!"); }}
              >
                Copy to clipboard
              </Button>
            </div>
          )}
        </Space>
      </Modal>

      {/* ── Active Sessions Modal ── */}
      <Modal
        title={<span><LockOutlined style={{ marginRight: 8 }} />Active Sessions</span>}
        open={sessionsOpen}
        onCancel={() => setSessionsOpen(false)}
        footer={null}
        width={800}
      >
        <Table
          dataSource={sessions}
          rowKey="jti"
          loading={sessionsLoading}
          size="small"
          pagination={{ pageSize: 10 }}
          columns={[
            { title: "User",       dataIndex: "username",   key: "username",   width: 130 },
            { title: "IP",         dataIndex: "ip_address", key: "ip_address", width: 120, render: (v) => v || "—" },
            { title: "Created",    dataIndex: "created_at", key: "created_at", width: 170, render: (v) => v ? new Date(v).toLocaleString() : "—" },
            { title: "Last Seen",  dataIndex: "last_seen",  key: "last_seen",  width: 170, render: (v) => v ? new Date(v).toLocaleString() : "—" },
            { title: "User Agent", dataIndex: "user_agent", key: "user_agent", render: (v) => <Text style={{ fontSize: 11 }}>{v || "—"}</Text> },
            {
              title: "Action", key: "action", width: 90,
              render: (_, row) => (
                <Popconfirm title="Revoke this session?" onConfirm={() => handleRevokeSession(row.jti)}>
                  <Button size="small" danger icon={<DeleteOutlined />}>Revoke</Button>
                </Popconfirm>
              ),
            },
          ]}
        />
      </Modal>

      {/* ── Tenant Branding Modal ── */}
      <Modal
        title={<span><GlobalOutlined style={{ marginRight: 8 }} />Tenant Branding</span>}
        open={brandingOpen}
        onCancel={() => setBrandingOpen(false)}
        onOk={handleSaveBranding}
        okText="Save"
        confirmLoading={brandingSaving}
        width={480}
      >
        <Space direction="vertical" style={{ width: "100%" }} size={16}>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>App Name</div>
            <Input
              value={branding.app_name}
              onChange={(e) => setBranding((b) => ({ ...b, app_name: e.target.value }))}
              placeholder="e.g. My OCR Platform"
            />
          </div>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>Primary Color</div>
            <Input
              value={branding.primary_color}
              onChange={(e) => setBranding((b) => ({ ...b, primary_color: e.target.value }))}
              placeholder="#1677ff"
              prefix={
                branding.primary_color ? (
                  <span style={{ display: "inline-block", width: 16, height: 16, borderRadius: 3, background: branding.primary_color, border: "1px solid #d9d9d9" }} />
                ) : null
              }
            />
          </div>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>Logo (base64 data URL)</div>
            <Input.TextArea
              value={branding.logo_data}
              onChange={(e) => setBranding((b) => ({ ...b, logo_data: e.target.value }))}
              rows={3}
              placeholder="data:image/png;base64,..."
            />
            {branding.logo_data && (
              <img
                src={branding.logo_data}
                alt="Logo preview"
                style={{ marginTop: 8, maxHeight: 60, maxWidth: 200, objectFit: "contain", border: "1px solid #eee", borderRadius: 4, padding: 4 }}
                onError={(e) => { e.target.style.display = "none"; }}
              />
            )}
          </div>
        </Space>
      </Modal>
    </div>
  );
}
