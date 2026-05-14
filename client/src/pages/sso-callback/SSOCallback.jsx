import { Spin, Typography } from "antd";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthPageShell, ErrorAlert } from "../../components/common";
import { ROUTES } from "../../constants/routes";
import { useAuth } from "../../contexts/AuthContext";

const { Text } = Typography;

/**
 * Landing page for the OIDC SSO callback.
 *
 * The backend redirects here as:
 *   {FRONTEND_URL}/sso-callback#token={jwt}
 *
 * The token lives in the URL fragment so it is never sent to any server.
 * This component reads it, calls signIn(), then navigates to the dashboard.
 */
function getTokenFromHash() {
  const fragment = window.location.hash; // "#token=eyJ..."
  const params   = new URLSearchParams(fragment.startsWith("#") ? fragment.slice(1) : fragment);
  return params.get("token");
}

export default function SSOCallback() {
  const navigate      = useNavigate();
  const { signIn }    = useAuth();
  const [error, setError] = useState(
    () => getTokenFromHash() ? "" : "SSO callback did not include an access token. Please try signing in again."
  );

  useEffect(() => {
    const token = getTokenFromHash();
    if (!token) return; // initial error already set via lazy state

    signIn(token)
      .then(() => navigate(ROUTES.ROOT, { replace: true }))
      .catch(() => setError("Failed to complete sign-in. Please try again."));
  }, [signIn, navigate]);

  if (error) {
    return (
      <AuthPageShell>
        <ErrorAlert message={error} onClose={() => navigate(ROUTES.LOGIN, { replace: true })} />
        <div style={{ textAlign: "center", marginTop: 16 }}>
          <Text
            type="secondary"
            style={{ cursor: "pointer" }}
            onClick={() => navigate(ROUTES.LOGIN, { replace: true })}
          >
            ← Back to sign in
          </Text>
        </div>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell>
      <Spin size="large" tip="Completing sign-in…" style={{ width: "100%", marginTop: 48 }} />
    </AuthPageShell>
  );
}
