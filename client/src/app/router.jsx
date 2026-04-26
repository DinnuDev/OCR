import { Spin } from "antd";
import { Navigate, Outlet, createBrowserRouter } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.jsx";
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
import AppLayout from "./AppLayout.jsx";

function AuthGuard() {
  const { token, loading } = useAuth();
  if (loading) return <Spin fullscreen tip="Authenticating…" />;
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
        element: <AppLayout />,
        children: [
          { index: true, element: <Dashboard /> },
          { path: "upload", element: <UploadPage /> },
          { path: "documents", element: <Documents /> },
          { path: "viewer/:id", element: <Viewer /> },
          { path: "schemas", element: <SchemaBuilder /> },
          { path: "rules", element: <RuleBuilder /> },
          { path: "workflows", element: <WorkflowBuilder /> },
        ],
      },
    ],
  },
]);
