import { createBrowserRouter } from "react-router-dom";
import Dashboard from "../pages/Dashboard.jsx";
import Documents from "../pages/Documents.jsx";
import SchemaBuilder from "../pages/SchemaBuilder.jsx";
import UploadPage from "../pages/Upload.jsx";
import Viewer from "../pages/Viewer.jsx";
import AppLayout from "./AppLayout.jsx";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: "upload", element: <UploadPage /> },
      { path: "documents", element: <Documents /> },
      { path: "viewer/:id", element: <Viewer /> },
      { path: "schemas", element: <SchemaBuilder /> },
    ],
  },
]);
