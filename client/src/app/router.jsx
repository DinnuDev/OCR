import { createBrowserRouter } from "react-router-dom";
import Dashboard from "../pages/Dashboard";
import Documents from "../pages/Documents";
import UploadPage from "../pages/Upload";
import Viewer from "../pages/Viewer";
import AppLayout from "./AppLayout";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: "upload", element: <UploadPage /> },
      { path: "documents", element: <Documents /> },
      { path: "viewer/:id", element: <Viewer /> },
    ],
  },
]);
