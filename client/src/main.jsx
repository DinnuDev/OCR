import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { RouterProvider } from "react-router-dom";
import { router } from "./app/router.jsx";
import { ExtractorProvider } from "./contexts/ExtractorContext.jsx";
import "./index.css";

// Configure PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
    },
  },
});

const theme = {
  token: {
    colorPrimary: "#2F54EB",
    colorSuccess: "#52c41a",
    colorWarning: "#faad14",
    colorError: "#ff4d4f",
    colorInfo: "#2F54EB",
    fontFamily:
      "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontSize: 14,
    borderRadius: 8,
    borderRadiusLG: 12,
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
    boxShadowSecondary: "0 4px 16px rgba(0, 0, 0, 0.08)",
  },
  components: {
    Card: {
      borderRadiusLG: 12,
    },
    Layout: {
      siderBg: "#001529",
      headerBg: "#ffffff",
    },
  },
};

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={theme}>
        <ExtractorProvider>
          <RouterProvider router={router} />
        </ExtractorProvider>
      </ConfigProvider>
    </QueryClientProvider>
  </StrictMode>,
);
