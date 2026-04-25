import { MobileOutlined, SafetyOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Divider, Input, Spin, Steps, Typography, message } from "antd";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { confirmMfa, getMfaSetup } from "../services/authService";
import "./MFASetup.css";

const { Title, Text, Paragraph } = Typography;

export default function MFASetup() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();
  const [messageApi, contextHolder] = message.useMessage();

  const tempToken = location.state?.tempToken;

  const [qrUri, setQrUri] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState(0); // 0=scan, 1=verify
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState("");

  // Redirect if we don't have a temp token
  useEffect(() => {
    if (!tempToken) {
      navigate("/login", { replace: true });
    }
  }, [tempToken, navigate]);

  // Fetch QR code data
  useEffect(() => {
    if (!tempToken) return;
    getMfaSetup(tempToken)
      .then(({ qr_uri, secret: s }) => {
        setQrUri(qr_uri);
        setSecret(s);
      })
      .catch((e) => setError(e.message))
      .finally(() => setFetching(false));
  }, [tempToken]);

  const handleVerify = async () => {
    if (code.length !== 6) {
      setError("Please enter the 6-digit code.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const { access_token } = await confirmMfa(code, tempToken);
      await signIn(access_token);
      navigate("/", { replace: true });
    } catch (e) {
      setError(e.message || "Invalid code. Please try again.");
      setCode("");
    } finally {
      setLoading(false);
    }
  };

  const copySecret = () => {
    navigator.clipboard.writeText(secret);
    messageApi.success("Secret copied!");
  };

  return (
    <>
      {contextHolder}
      <div className="mfa-page">
        <div className="mfa-glow" />
        <Card className="mfa-card" bordered={false}>
          {/* Header */}
          <div className="mfa-header">
            <div className="mfa-logo">
              <SafetyOutlined />
            </div>
            <Title level={4} style={{ margin: 0 }}>
              Set Up Authenticator
            </Title>
            <Text type="secondary" style={{ fontSize: 13, textAlign: "center" }}>
              Protect your account with two-factor authentication
            </Text>
          </div>

          <Divider style={{ margin: "16px 0" }} />

          <Steps
            size="small"
            current={step}
            style={{ marginBottom: 24 }}
            items={[
              { title: "Scan QR", icon: <MobileOutlined /> },
              { title: "Verify", icon: <SafetyOutlined /> },
            ]}
          />

          {error && (
            <Alert
              type="error"
              message={error}
              closable
              onClose={() => setError("")}
              style={{ marginBottom: 16 }}
            />
          )}

          {step === 0 && (
            <div className="mfa-scan-step">
              <div className="mfa-qr-wrapper">
                {fetching ? (
                  <Spin size="large" />
                ) : qrUri ? (
                  <QRCodeSVG
                    value={qrUri}
                    size={200}
                    style={{ background: "#fff", padding: 12, borderRadius: 12, display: "block" }}
                  />
                ) : (
                  <div className="mfa-qr-placeholder" />
                )}
              </div>

              <Paragraph style={{ textAlign: "center", fontSize: 13, marginBottom: 4 }}>
                Open <strong>Microsoft Authenticator</strong> (or any TOTP app),{" "}
                tap <em>Add account → Other</em> and scan the QR code.
              </Paragraph>

              <div className="mfa-manual-entry">
                <Text type="secondary" style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
                  Can't scan? Enter this key manually:
                </Text>
                <div className="mfa-secret-row">
                  <Text code copyable={{ onCopy: copySecret }} style={{ fontSize: 12, letterSpacing: 1 }}>
                    {secret || "Loading..."}
                  </Text>
                </div>
              </div>

              <Button
                type="primary"
                block
                size="large"
                style={{ marginTop: 20 }}
                disabled={!qrUri}
                onClick={() => setStep(1)}
              >
                I've Scanned the QR Code →
              </Button>
            </div>
          )}

          {step === 1 && (
            <div className="mfa-verify-step">
              <Paragraph style={{ textAlign: "center", marginBottom: 20 }}>
                Enter the <strong>6-digit code</strong> shown in your authenticator app to confirm setup.
              </Paragraph>

              <Input
                className="mfa-code-input"
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onPressEnter={handleVerify}
                size="large"
                maxLength={6}
                style={{ textAlign: "center", letterSpacing: 8, fontSize: 24, fontFamily: "monospace" }}
                autoFocus
              />

              <div className="mfa-verify-actions">
                <Button onClick={() => setStep(0)} disabled={loading}>
                  ← Back
                </Button>
                <Button
                  type="primary"
                  onClick={handleVerify}
                  loading={loading}
                  disabled={code.length !== 6}
                >
                  Confirm & Sign In
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
