import { MobileOutlined, SafetyOutlined } from "@ant-design/icons";
import { Button, Divider, Typography } from "antd";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AuthHeader, AuthPageShell, ErrorAlert, OTPInput } from "../../components/common";
import { AUTH } from "../../constants/labels";
import { ROUTES } from "../../constants/routes";
import { useAuth } from "../../contexts/AuthContext";
import { validateMfa } from "../../services/authService";

const { Paragraph } = Typography;

export default function MFAVerify() {
  const navigate  = useNavigate();
  const location  = useLocation();
  const { signIn } = useAuth();

  const tempToken   = location.state?.tempToken;
  const accessToken = location.state?.accessToken; // when MFA is globally disabled

  const [code,    setCode]    = useState("");
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  // MFA globally bypassed — sign in immediately
  useEffect(() => {
    if (accessToken) {
      signIn(accessToken).then(() => navigate(ROUTES.ROOT, { replace: true }));
    }
  }, [accessToken, signIn, navigate]);

  useEffect(() => {
    if (!tempToken && !accessToken) navigate(ROUTES.LOGIN, { replace: true });
  }, [tempToken, accessToken, navigate]);

  const handleVerify = async () => {
    if (code.length !== 6) { setError(AUTH.OTP.LENGTH_ERROR); return; }
    setError("");
    setLoading(true);
    try {
      const { access_token } = await validateMfa(code, tempToken);
      await signIn(access_token);
      navigate(ROUTES.ROOT, { replace: true });
    } catch (e) {
      setError(e.message || AUTH.OTP.INVALID_ERROR);
      setCode("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPageShell>
      <AuthHeader
        icon={<MobileOutlined />}
        title={AUTH.MFA_VERIFY.TITLE}
        subtitle={AUTH.MFA_VERIFY.SUBTITLE}
      />

      <Divider className="auth-u-divider" />

      <div className="auth-verify-step">
        <Paragraph className="auth-u-verify-intro">
          {AUTH.MFA_VERIFY.INSTRUCTIONS}
        </Paragraph>

        <ErrorAlert message={error} onClose={() => setError("")} className="auth-u-mb16" />

        <OTPInput
          value={code}
          onChange={setCode}
          onConfirm={handleVerify}
        />

        <Button
          type="primary"
          size="large"
          className="auth-u-mt20 auth-u-min-btn"
          onClick={handleVerify}
          loading={loading}
          disabled={code.length !== 6}
          icon={<SafetyOutlined />}
        >
          {AUTH.MFA_VERIFY.SUBMIT}
        </Button>

        <Button
          type="link"
          className="auth-u-mt8"
          onClick={() => navigate(ROUTES.LOGIN, { replace: true })}
        >
          {AUTH.MFA_VERIFY.BACK}
        </Button>
      </div>
    </AuthPageShell>
  );
}
