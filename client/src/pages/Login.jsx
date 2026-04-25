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

  const [configured, setConfigured] = useState(null); // null | true | false
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // If already logged in, redirect to dashboard
  useEffect(() => {
    if (token) navigate("/", { replace: true });
  }, [token, navigate]);

  // Check whether the system is configured
  useEffect(() => {
    getAuthStatus()
      .then(({ configured: c }) => setConfigured(c))
      .catch(() => setConfigured(true));
  }, []);

  const handleSubmit = async ({ username, password }) => {
    setError("");
    setLoading(true);
    try {
      const { temp_token, step } = await login(username, password);
      if (step === "mfa_setup") {
        navigate("/mfa-setup", { state: { tempToken: temp_token } });
      } else {
        navigate("/mfa-verify", { state: { tempToken: temp_token } });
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
        {/* Header */}
        <div className="login-header">
          <div className="login-logo">
            <SafetyOutlined />
          </div>
          <Title level={3} style={{ margin: 0 }}>
            OCR Engine
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Sign in to your account
          </Text>
        </div>

        <Divider style={{ margin: "16px 0" }} />

        {error && (
          <Alert
            type="error"
            message={error}
            closable
            onClose={() => setError("")}
            style={{ marginBottom: 16 }}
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

          <Form.Item style={{ marginBottom: 8 }}>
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

        <Divider style={{ margin: "16px 0" }} />

        <div className="login-footer">
          <Text type="secondary" style={{ fontSize: 13 }}>
            {configured === false ? "No account yet? " : "New installation? "}
            <Link to="/register">Create account</Link>
          </Text>
        </div>
      </Card>
    </div>
  );
}

