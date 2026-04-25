import { LockOutlined, SafetyOutlined, UserOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Divider, Form, Input, Typography } from "antd";
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { getAuthStatus, initialSetup } from "../services/authService";
import "./Register.css";

const { Title, Text } = Typography;

export default function Register() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [form] = Form.useForm();

  const [status, setStatus] = useState(null); // null | "available" | "taken"
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Already logged in → go home
  useEffect(() => {
    if (token) navigate("/", { replace: true });
  }, [token, navigate]);

  // Check whether first-run setup is still possible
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
      navigate("/mfa-setup", { state: { tempToken: temp_token } });
    } catch (e) {
      setError(e.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="register-page">
      <div className="register-glow" />
      <Card className="register-card" bordered={false}>
        {/* Header */}
        <div className="register-header">
          <div className="register-logo">
            <SafetyOutlined />
          </div>
          <Title level={3} style={{ margin: 0 }}>
            Create Account
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Set up the admin account for OCR Engine
          </Text>
        </div>

        <Divider style={{ margin: "16px 0" }} />

        {status === "taken" && (
          <Alert
            type="info"
            message="An account already exists."
            description="Only one admin account can be created. Please sign in instead."
            style={{ marginBottom: 16 }}
          />
        )}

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
          disabled={status !== "available"}
        >
          <Form.Item
            name="username"
            rules={[
              { required: true, message: "Please enter a username" },
              { min: 3, message: "At least 3 characters" },
            ]}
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
              { required: true, message: "Please enter a password" },
              { min: 8, message: "Password must be at least 8 characters" },
            ]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Password"
              size="large"
              autoComplete="new-password"
            />
          </Form.Item>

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

          <Form.Item style={{ marginBottom: 8 }}>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={loading}
              disabled={status !== "available"}
            >
              Create Account
            </Button>
          </Form.Item>
        </Form>

        {status === "available" && (
          <div className="register-mfa-notice">
            <Text type="secondary" style={{ fontSize: 12 }}>
              You will be asked to set up an Authenticator app (TOTP) on the next step.
            </Text>
          </div>
        )}

        <Divider style={{ margin: "16px 0" }} />

        <div className="register-footer">
          <Text type="secondary" style={{ fontSize: 13 }}>
            Already have an account?{" "}
            <Link to="/login">Sign in</Link>
          </Text>
        </div>
      </Card>
    </div>
  );
}
