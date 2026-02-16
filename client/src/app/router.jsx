import { createBrowserRouter } from "react-router-dom";
import Dashboard from "../pages/Dashboard.jsx";
import Documents from "../pages/Documents.jsx";
import UploadPage from "../pages/Upload.jsx";
import Viewer from "../pages/Viewer.jsx";
import ExtractorListPage from "../pages/json-extractor/ExtractorListPage.jsx";
import BuilderPage from "../pages/json-extractor/BuilderPage.jsx";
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
      { path: "json-extractor", element: <ExtractorListPage /> },
      { path: "json-extractor/builder/:extractorId", element: <BuilderPage /> },
    ],
  },
]);
