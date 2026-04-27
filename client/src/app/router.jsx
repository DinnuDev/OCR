import { Spin } from "antd";
import { Navigate, Outlet, createBrowserRouter } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.jsx";
import { RBACProvider } from "../contexts/RBACContext.jsx";
import PermissionGate from "../components/PermissionGate.jsx";
import Login from "../pages/Login.jsx";
import Register from "../pages/Register.jsx";
import MFASetup from "../pages/MFASetup.jsx";
import MFAVerify from "../pages/MFAVerify.jsx";
import Dashboard from "../pages/Dashboard.jsx";
import Documents from "../pages/Documents.jsx";
import SchemaBuilder from "../pages/SchemaBuilder.jsx";
import UploadPage from "../pages/Upload.jsx";
import Viewer from "../pages/Viewer.jsx";
import RuleBuilder from "../pages/RuleBuilder.jsx";
import WorkflowBuilder from "../pages/WorkflowBuilder.jsx";
import AdminPanel from "../pages/AdminPanel.jsx";
import NoAccess from "../pages/NoAccess.jsx";
import AppLayout from "./AppLayout.jsx";

function AuthGuard() {
  const { token, loading } = useAuth();
  if (loading) return <Spin fullscreen description="Authenticating…" />;
  if (!token) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  { path: "/login",    element: <Login /> },
  { path: "/register", element: <Register /> },
  { path: "/mfa-setup",  element: <MFASetup /> },
  { path: "/mfa-verify", element: <MFAVerify /> },
  {
    element: <AuthGuard />,
    children: [
      {
        path: "/",
        element: <RBACProvider><AppLayout /></RBACProvider>,
        children: [
          { index: true, element: <PermissionGate routeKey="dashboard"><Dashboard /></PermissionGate> },
          { path: "upload",    element: <PermissionGate routeKey="upload"><UploadPage /></PermissionGate> },
          { path: "documents", element: <PermissionGate routeKey="documents"><Documents /></PermissionGate> },
          { path: "viewer/:id", element: <Viewer /> },  // accessed via link — no gate needed
          { path: "schemas",   element: <PermissionGate routeKey="schemas"><SchemaBuilder /></PermissionGate> },
          { path: "rules",     element: <PermissionGate routeKey="rules"><RuleBuilder /></PermissionGate> },
          { path: "workflows", element: <PermissionGate routeKey="workflows"><WorkflowBuilder /></PermissionGate> },
          { path: "admin",     element: <PermissionGate routeKey="admin"><AdminPanel /></PermissionGate> },
          { path: "no-access", element: <NoAccess /> },
        ],
      },
    ],
  },
]);
