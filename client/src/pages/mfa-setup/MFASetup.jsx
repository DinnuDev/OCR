import { MobileOutlined, SafetyOutlined } from "@ant-design/icons";
import { Button, Divider, Spin, Steps, Typography, message } from "antd";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AuthHeader, AuthPageShell, ErrorAlert, OTPInput } from "../../components/common";
import { AUTH } from "../../constants/labels";
import { ROUTES } from "../../constants/routes";
import { useAuth } from "../../contexts/AuthContext";
import { confirmMfa, getMfaSetup } from "../../services/authService";

const { Text, Paragraph } = Typography;

export default function MFASetup() {
  const navigate  = useNavigate();
  const location  = useLocation();
  const { signIn } = useAuth();
  const [messageApi, contextHolder] = message.useMessage();

  const tempToken = location.state?.tempToken;

  const [qrUri,    setQrUri]    = useState("");
  const [secret,   setSecret]   = useState("");
  const [code,     setCode]     = useState("");
  const [step,     setStep]     = useState(0);
  const [loading,  setLoading]  = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error,    setError]    = useState("");

  useEffect(() => {
    if (!tempToken) navigate(ROUTES.LOGIN, { replace: true });
  }, [tempToken, navigate]);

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
    if (code.length !== 6) { setError(AUTH.OTP.LENGTH_ERROR); return; }
    setError("");
    setLoading(true);
    try {
      const { access_token } = await confirmMfa(code, tempToken);
      await signIn(access_token);
      navigate(ROUTES.ROOT, { replace: true });
    } catch (e) {
      setError(e.message || AUTH.OTP.INVALID_ERROR);
      setCode("");
    } finally {
      setLoading(false);
    }
  };

  const copySecret = () => {
    navigator.clipboard.writeText(secret);
    messageApi.success(AUTH.MFA_SETUP.COPY_SUCCESS);
  };

  return (
    <>
      {contextHolder}
      <AuthPageShell cardSize="md">
        <AuthHeader
          title={AUTH.MFA_SETUP.TITLE}
          subtitle={AUTH.MFA_SETUP.SUBTITLE}
        />

        <Divider className="auth-u-divider" />

        <Steps
          size="small"
          current={step}
          className="auth-u-mb24"
          items={[
            { title: AUTH.MFA_SETUP.STEP_SCAN,   icon: <MobileOutlined /> },
            { title: AUTH.MFA_SETUP.STEP_VERIFY,  icon: <SafetyOutlined /> },
          ]}
        />

        <ErrorAlert message={error} onClose={() => setError("")} />

        {step === 0 && (
          <div className="auth-scan-step">
            <div className="auth-qr-wrapper">
              {fetching ? (
                <Spin size="large" />
              ) : qrUri ? (
                <QRCodeSVG value={qrUri} size={200} className="auth-qr-image" />
              ) : (
                <div className="auth-qr-placeholder" />
              )}
            </div>

            <Paragraph className="auth-u-center auth-u-fs13 auth-u-mb8">
              {AUTH.MFA_SETUP.SCAN_INSTRUCTIONS}
            </Paragraph>

            <div className="auth-manual-entry">
              <Text type="secondary" className="auth-u-hint">
                {AUTH.MFA_SETUP.CANT_SCAN}
              </Text>
              <div className="auth-secret-row">
                <Text code copyable={{ onCopy: copySecret }} className="auth-u-secret">
                  {secret || AUTH.MFA_SETUP.SECRET_LOADING}
                </Text>
              </div>
            </div>

            <Button
              type="primary"
              block
              size="large"
              className="auth-u-mt20"
              disabled={!qrUri}
              onClick={() => setStep(1)}
            >
              {AUTH.MFA_SETUP.NEXT_BTN}
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="auth-verify-step">
            <Paragraph className="auth-u-verify-intro">
              {AUTH.MFA_SETUP.VERIFY_INSTRUCTIONS}
            </Paragraph>

            <OTPInput
              value={code}
              onChange={setCode}
              onConfirm={handleVerify}
            />

            <div className="auth-verify-actions">
              <Button onClick={() => setStep(0)} disabled={loading}>
                {AUTH.MFA_SETUP.BACK_BTN}
              </Button>
              <Button
                type="primary"
                onClick={handleVerify}
                loading={loading}
                disabled={code.length !== 6}
              >
                {AUTH.MFA_SETUP.CONFIRM_BTN}
              </Button>
            </div>
          </div>
        )}
      </AuthPageShell>
    </>
  );
}
