import { LockOutlined, SafetyOutlined, UserOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Divider, Form, Input, Typography } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { getAuthStatus, login } from "../services/authService";
import "./Login.css";

const { Title, Text } = Typography;

export default function Login() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [form] = Form.useForm();

  const [configured, setConfigured] = useState(null); 
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (token) navigate("/", { replace: true });
  }, [token, navigate]);

  useEffect(() => {
    getAuthStatus()
      .then(({ configured: c }) => setConfigured(c))
      .catch(() => setConfigured(true));
  }, []);

  const handleSubmit = async ({ username, password }) => {
    setError("");
    setLoading(true);
    try {
      const result = await login(username, password);
      if (result.step === "done") {
        // MFA is globally disabled — access token returned directly
        navigate("/mfa-verify", { state: { accessToken: result.access_token } });
      } else if (result.step === "mfa_setup") {
        navigate("/mfa-setup", { state: { tempToken: result.temp_token } });
      } else {
        navigate("/mfa-verify", { state: { tempToken: result.temp_token } });
      }
    } catch (e) {
      setError(e.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-glow" />
      <Card className="login-card" bordered={false}>

        <div className="login-header">
          <div className="login-logo">
            <SafetyOutlined />
          </div>
          <Title level={3} className="u-m-0">
            OCR Engine
          </Title>
          <Text type="secondary" className="u-fs-13">
            Sign in to your account
          </Text>
        </div>

        <Divider className="u-m-16px-0" />

        {error && (
          <Alert
            type="error"
            message={error}
            closable
            onClose={() => setError("")}
            className="u-mb-16"
          />
        )}

        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          requiredMark={false}
          disabled={configured === null}
        >
          <Form.Item
            name="username"
            rules={[{ required: true, message: "Please enter your username" }]}
          >
            <Input
              prefix={<UserOutlined />}
              placeholder="Username"
              size="large"
              autoComplete="username"
              autoFocus
            />
          </Form.Item>

          <Form.Item
            name="password"
            rules={[{ required: true, message: "Please enter your password" }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Password"
              size="large"
              autoComplete="current-password"
            />
          </Form.Item>

          <Form.Item className="u-mb-8">
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={loading}
            >
              Sign In
            </Button>
          </Form.Item>
        </Form>

        <Divider className="u-m-16px-0" />

        <div className="login-footer">
          <Text type="secondary" className="u-fs-13">
            {configured === false ? "No account yet? " : "New installation? "}
            <Link to="/register">Create account</Link>
          </Text>
        </div>
      </Card>
    </div>
  );
}
