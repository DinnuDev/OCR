import { LockOutlined, UserOutlined, SafetyOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Divider, Form, Input, Typography } from "antd";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { getAuthStatus, initialSetup, login } from "../services/authService";
import "./Login.css";

const { Title, Text } = Typography;

export default function Login() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [form] = Form.useForm();

  const [mode, setMode] = useState(null); // "login" | "setup" | null
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // If already logged in, redirect to dashboard
  useEffect(() => {
    if (token) navigate("/", { replace: true });
  }, [token, navigate]);

  // Detect first-run vs normal login
  useEffect(() => {
    getAuthStatus()
      .then(({ configured }) => setMode(configured ? "login" : "setup"))
      .catch(() => setMode("login"));
  }, []);

  const handleSubmit = async ({ username, password }) => {
    setError("");
    setLoading(true);
    try {
      if (mode === "setup") {
        const { temp_token } = await initialSetup(username, password);
        navigate("/mfa-setup", { state: { tempToken: temp_token } });
      } else {
        const { temp_token, step } = await login(username, password);
        if (step === "mfa_setup") {
          navigate("/mfa-setup", { state: { tempToken: temp_token } });
        } else {
          navigate("/mfa-verify", { state: { tempToken: temp_token } });
        }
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
            {mode === "setup"
              ? "Create your admin account to get started"
              : "Sign in to your account"}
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
          disabled={mode === null}
        >
          <Form.Item
            name="username"
            rules={[
              { required: true, message: "Please enter your username" },
              mode === "setup" && { min: 3, message: "At least 3 characters" },
            ].filter(Boolean)}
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
            rules={[
              { required: true, message: "Please enter your password" },
              mode === "setup" && {
                min: 8,
                message: "Password must be at least 8 characters",
              },
            ].filter(Boolean)}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Password"
              size="large"
              autoComplete={mode === "setup" ? "new-password" : "current-password"}
            />
          </Form.Item>

          {mode === "setup" && (
            <Form.Item
              name="confirmPassword"
              dependencies={["password"]}
              rules={[
                { required: true, message: "Please confirm your password" },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue("password") === value) {
                      return Promise.resolve();
                    }
                    return Promise.reject(new Error("Passwords do not match"));
                  },
                }),
              ]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="Confirm Password"
                size="large"
                autoComplete="new-password"
              />
            </Form.Item>
          )}

          <Form.Item style={{ marginBottom: 0 }}>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={loading}
            >
              {mode === "setup" ? "Create Account" : "Sign In"}
            </Button>
          </Form.Item>
        </Form>

        {mode === "setup" && (
          <div className="login-mfa-notice">
            <Text type="secondary" style={{ fontSize: 12 }}>
              You will be asked to set up Microsoft Authenticator (or any TOTP
              app) on the next step.
            </Text>
          </div>
        )}
      </Card>
    </div>
  );
}
