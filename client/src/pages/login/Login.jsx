import { LockOutlined, UserOutlined } from "@ant-design/icons";
import { Button, Divider, Form, Input, Typography } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthHeader, AuthPageShell, ErrorAlert } from "../../components/common";
import { AUTH } from "../../constants/labels";
import { ROUTES } from "../../constants/routes";
import { useAuth } from "../../contexts/AuthContext";
import { getAuthStatus, getSsoProviders, login } from "../../services/authService";

const { Text } = Typography;

export default function Login() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [form] = Form.useForm();

  const [configured, setConfigured] = useState(null);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState("");
  const [ssoProviders, setSsoProviders] = useState([]);

  useEffect(() => {
    if (token) navigate(ROUTES.ROOT, { replace: true });
  }, [token, navigate]);

  useEffect(() => {
    getAuthStatus()
      .then(({ configured: c }) => setConfigured(c))
      .catch(() => setConfigured(true));
    getSsoProviders()
      .then(({ providers }) => setSsoProviders(providers || []))
      .catch(() => {});
  }, []);

  const handleSubmit = async ({ username, password }) => {
    setError("");
    setLoading(true);
    try {
      const result = await login(username, password);
      if (result.step === "done") {
        navigate(ROUTES.MFA_VERIFY, { state: { accessToken: result.access_token } });
      } else if (result.step === "mfa_setup") {
        navigate(ROUTES.MFA_SETUP, { state: { tempToken: result.temp_token } });
      } else {
        navigate(ROUTES.MFA_VERIFY, { state: { tempToken: result.temp_token } });
      }
    } catch (e) {
      setError(e.message || AUTH.GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPageShell>
      <AuthHeader title={AUTH.LOGIN.TITLE} subtitle={AUTH.LOGIN.SUBTITLE} />

      <Divider className="auth-u-divider" />

      <ErrorAlert message={error} onClose={() => setError("")} />

      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        requiredMark={false}
        disabled={configured === null}
      >
        <Form.Item
          name="username"
          rules={[{ required: true, message: AUTH.LOGIN.USERNAME_REQUIRED }]}
        >
          <Input
            prefix={<UserOutlined />}
            placeholder={AUTH.LOGIN.USERNAME_PLACEHOLDER}
            size="large"
            autoComplete="username"
            autoFocus
          />
        </Form.Item>

        <Form.Item
          name="password"
          rules={[{ required: true, message: AUTH.LOGIN.PASSWORD_REQUIRED }]}
        >
          <Input.Password
            prefix={<LockOutlined />}
            placeholder={AUTH.LOGIN.PASSWORD_PLACEHOLDER}
            size="large"
            autoComplete="current-password"
          />
        </Form.Item>

        <Form.Item className="auth-u-mb8">
          <Button type="primary" htmlType="submit" size="large" block loading={loading}>
            {AUTH.LOGIN.SUBMIT}
          </Button>
        </Form.Item>
      </Form>

      <Divider className="auth-u-divider" />

      {ssoProviders.length > 0 && (
        <>
          {ssoProviders.map((p) => (
            <Button
              key={p.name}
              size="large"
              block
              style={{ marginBottom: 8 }}
              onClick={() => { window.location.href = p.login_url; }}
            >
              {p.label}
            </Button>
          ))}
          <Divider className="auth-u-divider" />
        </>
      )}

      <div className="auth-footer">
        <Text type="secondary" className="auth-u-fs13">
          {configured === false ? AUTH.LOGIN.FOOTER_NEW : AUTH.LOGIN.FOOTER_INSTALL}
          <Link to={ROUTES.REGISTER}>{AUTH.LOGIN.FOOTER_LINK}</Link>
        </Text>
      </div>
    </AuthPageShell>
  );
}
