import { Spin } from "antd";
import { Navigate, Outlet, createBrowserRouter } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.jsx";
import { RBACProvider } from "../contexts/RBACContext.jsx";
import PermissionGate from "../components/PermissionGate.jsx";
import Login from "../pages/login/Login.jsx";
import Register from "../pages/register/Register.jsx";
import MFASetup from "../pages/mfa-setup/MFASetup.jsx";
import MFAVerify from "../pages/mfa-verify/MFAVerify.jsx";
import Dashboard from "../pages/dashboard/Dashboard.jsx";
import Documents from "../pages/documents/Documents.jsx";
import SchemaBuilder from "../pages/schema-builder/SchemaBuilder.jsx";
import UploadPage from "../pages/upload/Upload.jsx";
import Viewer from "../pages/viewer/Viewer.jsx";
import RuleBuilder from "../pages/rule-builder/RuleBuilder.jsx";
import WorkflowBuilder from "../pages/workflow-builder/WorkflowBuilder.jsx";
import AccuracyDashboard from "../pages/accuracy-dashboard/AccuracyDashboard.jsx";
import TrainingStudio from "../pages/training/TrainingStudio.jsx";
import AdminPanel from "../pages/admin-panel/AdminPanel.jsx";
import LLMSettingsPage from "../pages/llm-settings/LLMSettingsPage.jsx";
import NoAccess from "../pages/no-access/NoAccess.jsx";
import SSOCallback from "../pages/sso-callback/SSOCallback.jsx";
import AppLayout from "./AppLayout.jsx";
import { ROUTES } from "../constants/routes.js";

// eslint-disable-next-line react-refresh/only-export-components
function AuthGuard() {
  const { token, loading } = useAuth();
  if (loading) return <Spin fullscreen description="Authenticating…" />;
  if (!token) return <Navigate to={ROUTES.LOGIN} replace />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  { path: ROUTES.LOGIN,        element: <Login /> },
  { path: ROUTES.REGISTER,     element: <Register /> },
  { path: ROUTES.MFA_SETUP,    element: <MFASetup /> },
  { path: ROUTES.MFA_VERIFY,   element: <MFAVerify /> },
  { path: ROUTES.SSO_CALLBACK, element: <SSOCallback /> },
  {
    element: <AuthGuard />,
    children: [
      {
        path: ROUTES.ROOT,
        element: <RBACProvider><AppLayout /></RBACProvider>,
        children: [
          { index: true, element: <PermissionGate routeKey="dashboard"><Dashboard /></PermissionGate> },
          { path: "upload",    element: <PermissionGate routeKey="upload"><UploadPage /></PermissionGate> },
          { path: "documents", element: <PermissionGate routeKey="documents"><Documents /></PermissionGate> },
          { path: "viewer/:id", element: <Viewer /> },
          { path: "schemas",   element: <PermissionGate routeKey="schemas"><SchemaBuilder /></PermissionGate> },
          { path: "rules",     element: <PermissionGate routeKey="rules"><RuleBuilder /></PermissionGate> },
          { path: "workflows", element: <PermissionGate routeKey="workflows"><WorkflowBuilder /></PermissionGate> },
          { path: "accuracy",  element: <AccuracyDashboard /> },
          { path: "training", element: <TrainingStudio /> },
          { path: "admin",     element: <PermissionGate routeKey="admin"><AdminPanel /></PermissionGate> },
          { path: "settings/llm", element: <PermissionGate routeKey="admin"><LLMSettingsPage /></PermissionGate> },
          { path: "no-access", element: <NoAccess /> },
        ],
      },
    ],
  },
]);
