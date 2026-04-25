import { MobileOutlined, SafetyOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Divider, Input, Typography } from "antd";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { validateMfa } from "../services/authService";
import "./MFASetup.css"; // reuse identical layout styles

const { Title, Text, Paragraph } = Typography;

export default function MFAVerify() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();

  const tempToken = location.state?.tempToken;

  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!tempToken) navigate("/login", { replace: true });
  }, [tempToken, navigate]);

  const handleVerify = async () => {
    if (code.length !== 6) {
      setError("Please enter the 6-digit code.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const { access_token } = await validateMfa(code, tempToken);
      await signIn(access_token);
      navigate("/", { replace: true });
    } catch (e) {
      setError(e.message || "Invalid code. Please try again.");
      setCode("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mfa-page">
      <div className="mfa-glow" />
      <Card className="mfa-card" bordered={false}>
        <div className="mfa-header">
          <div className="mfa-logo">
            <MobileOutlined />
          </div>
          <Title level={4} style={{ margin: 0 }}>
            Two-Factor Authentication
          </Title>
          <Text type="secondary" style={{ fontSize: 13, textAlign: "center" }}>
            OCR Engine
          </Text>
        </div>

        <Divider style={{ margin: "16px 0" }} />

        <div className="mfa-verify-step">
          <Paragraph style={{ textAlign: "center", marginBottom: 20, color: "rgba(255,255,255,0.65)" }}>
            Open <strong>Microsoft Authenticator</strong> (or your TOTP app) and
            enter the 6-digit code shown for <em>OCR Engine</em>.
          </Paragraph>

          {error && (
            <Alert
              type="error"
              message={error}
              closable
              onClose={() => setError("")}
              style={{ marginBottom: 16, width: "100%" }}
            />
          )}

          <Input
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onPressEnter={handleVerify}
            size="large"
            maxLength={6}
            style={{
              textAlign: "center",
              letterSpacing: 8,
              fontSize: 28,
              fontFamily: "monospace",
              width: 200,
            }}
            autoFocus
          />

          <Button
            type="primary"
            size="large"
            style={{ marginTop: 20, minWidth: 200 }}
            onClick={handleVerify}
            loading={loading}
            disabled={code.length !== 6}
            icon={<SafetyOutlined />}
          >
            Verify Code
          </Button>

          <Button
            type="link"
            style={{ marginTop: 8 }}
            onClick={() => navigate("/login", { replace: true })}
          >
            ← Back to Sign In
          </Button>
        </div>
      </Card>
    </div>
  );
}
