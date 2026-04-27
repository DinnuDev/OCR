import { MobileOutlined, SafetyOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Divider, Input, Typography } from "antd";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { validateMfa } from "../services/authService";
import "./MFASetup.css"; 

const { Title, Text, Paragraph } = Typography;

export default function MFAVerify() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();

  const tempToken = location.state?.tempToken;
  const accessToken = location.state?.accessToken; // when MFA is globally disabled

  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // If MFA is globally bypassed, sign in immediately with the provided access token
  useEffect(() => {
    if (accessToken) {
      signIn(accessToken).then(() => navigate("/", { replace: true }));
    }
  }, [accessToken, signIn, navigate]);

  useEffect(() => {
    if (!tempToken && !accessToken) navigate("/login", { replace: true });
  }, [tempToken, accessToken, navigate]);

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
          <Title level={4} className="u-m-0">
            Two-Factor Authentication
          </Title>
          <Text type="secondary" className="u-ui-71">
            OCR Engine
          </Text>
        </div>

        <Divider className="u-m-16px-0" />

        <div className="mfa-verify-step">
          <Paragraph className="u-mfa-verify-step-1">
            Open <strong>Microsoft Authenticator</strong> (or your TOTP app) and
            enter the 6-digit code shown for <em>OCR Engine</em>.
          </Paragraph>

          {error && (
            <Alert
              type="error"
              message={error}
              closable
              onClose={() => setError("")}
              className="u-ui-74"
            />
          )}

          <Input
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onPressEnter={handleVerify}
            size="large"
            maxLength={6}
            className="u-ui-73"
            autoFocus
          />

          <Button
            type="primary"
            size="large"
            className="u-ui-72"
            onClick={handleVerify}
            loading={loading}
            disabled={code.length !== 6}
            icon={<SafetyOutlined />}
          >
            Verify Code
          </Button>

          <Button
            type="link"
            className="u-mt-8"
            onClick={() => navigate("/login", { replace: true })}
          >
            ← Back to Sign In
          </Button>
        </div>
      </Card>
    </div>
  );
}
