import { LockOutlined, UserOutlined } from "@ant-design/icons";
import { Alert, Button, Divider, Form, Input, Typography } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthHeader, AuthPageShell, ErrorAlert } from "../../components/common";
import { AUTH } from "../../constants/labels";
import { ROUTES } from "../../constants/routes";
import { useAuth } from "../../contexts/AuthContext";
import { getAuthStatus, initialSetup } from "../../services/authService";

const { Text } = Typography;

export default function Register() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [form] = Form.useForm();

  const [status, setStatus]   = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  useEffect(() => {
    if (token) navigate(ROUTES.ROOT, { replace: true });
  }, [token, navigate]);

  useEffect(() => {
    getAuthStatus()
      .then(({ configured }) => setStatus(configured ? "taken" : "available"))
      .catch(() => setStatus("available"));
  }, []);

  const handleSubmit = async ({ username, password }) => {
    setError("");
    setLoading(true);
    try {
      const { temp_token } = await initialSetup(username, password);
      navigate(ROUTES.MFA_SETUP, { state: { tempToken: temp_token } });
    } catch (e) {
      setError(e.message || AUTH.GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPageShell>
      <AuthHeader title={AUTH.REGISTER.TITLE} subtitle={AUTH.REGISTER.SUBTITLE} />

      <Divider className="auth-u-divider" />

      {status === "taken" && (
        <Alert
          type="info"
          message={AUTH.REGISTER.ACCOUNT_EXISTS_TITLE}
          description={AUTH.REGISTER.ACCOUNT_EXISTS_DESC}
          className="auth-u-mb16"
        />
      )}

      <ErrorAlert message={error} onClose={() => setError("")} />

      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        requiredMark={false}
        disabled={status !== "available"}
      >
        <Form.Item
          name="username"
          rules={[
            { required: true, message: AUTH.REGISTER.USERNAME_REQUIRED },
            { min: 3,         message: AUTH.REGISTER.USERNAME_MIN },
          ]}
        >
          <Input
            prefix={<UserOutlined />}
            placeholder={AUTH.REGISTER.USERNAME_PLACEHOLDER}
            size="large"
            autoComplete="username"
            autoFocus
          />
        </Form.Item>

        <Form.Item
          name="password"
          rules={[
            { required: true, message: AUTH.REGISTER.PASSWORD_REQUIRED },
            { min: 8,         message: AUTH.REGISTER.PASSWORD_MIN },
          ]}
        >
          <Input.Password
            prefix={<LockOutlined />}
            placeholder={AUTH.REGISTER.PASSWORD_PLACEHOLDER}
            size="large"
            autoComplete="new-password"
          />
        </Form.Item>

        <Form.Item
          name="confirmPassword"
          dependencies={["password"]}
          rules={[
            { required: true, message: AUTH.REGISTER.CONFIRM_REQUIRED },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue("password") === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error(AUTH.REGISTER.CONFIRM_MISMATCH));
              },
            }),
          ]}
        >
          <Input.Password
            prefix={<LockOutlined />}
            placeholder={AUTH.REGISTER.CONFIRM_PLACEHOLDER}
            size="large"
            autoComplete="new-password"
          />
        </Form.Item>

        <Form.Item className="auth-u-mb8">
          <Button
            type="primary"
            htmlType="submit"
            size="large"
            block
            loading={loading}
            disabled={status !== "available"}
          >
            {AUTH.REGISTER.SUBMIT}
          </Button>
        </Form.Item>
      </Form>

      {status === "available" && (
        <div className="auth-notice auth-u-mb8">
          <Text type="secondary" className="auth-u-fs12">
            {AUTH.REGISTER.MFA_NOTICE}
          </Text>
        </div>
      )}

      <Divider className="auth-u-divider" />

      <div className="auth-footer">
        <Text type="secondary" className="auth-u-fs13">
          {AUTH.REGISTER.FOOTER}
          <Link to={ROUTES.LOGIN}>{AUTH.REGISTER.FOOTER_LINK}</Link>
        </Text>
      </div>
    </AuthPageShell>
  );
}
