import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileTextOutlined,
  FileWordOutlined,
  FolderOpenOutlined,
} from "@ant-design/icons";

/**
 * Shared UI constants — file type configs, status maps, sizes, breakpoints.
 * Import from here instead of re-declaring in multiple pages.
 */

// ── File type icon + color + label config ──────────────────────────────────
export const FILE_TYPE_CONFIG = {
  pdf:  { icon: <FilePdfOutlined />,   color: "#ff4d4f", label: "PDF",      tagClass: "file-tag-pdf"   },
  png:  { icon: <FileImageOutlined />, color: "#13c2c2", label: "PNG",      tagClass: "file-tag-image" },
  jpg:  { icon: <FileImageOutlined />, color: "#13c2c2", label: "JPG",      tagClass: "file-tag-image" },
  jpeg: { icon: <FileImageOutlined />, color: "#13c2c2", label: "JPEG",     tagClass: "file-tag-image" },
  tiff: { icon: <FileImageOutlined />, color: "#722ed1", label: "TIFF",     tagClass: "file-tag-image" },
  tif:  { icon: <FileImageOutlined />, color: "#722ed1", label: "TIF",      tagClass: "file-tag-image" },
  bmp:  { icon: <FileImageOutlined />, color: "#13c2c2", label: "BMP",      tagClass: "file-tag-image" },
  gif:  { icon: <FileImageOutlined />, color: "#13c2c2", label: "GIF",      tagClass: "file-tag-image" },
  webp: { icon: <FileImageOutlined />, color: "#13c2c2", label: "WEBP",     tagClass: "file-tag-image" },
  docx: { icon: <FileWordOutlined />,  color: "#1890ff", label: "DOCX",     tagClass: "file-tag-doc"   },
  doc:  { icon: <FileWordOutlined />,  color: "#1890ff", label: "DOC",      tagClass: "file-tag-doc"   },
  odt:  { icon: <FileWordOutlined />,  color: "#1890ff", label: "ODT",      tagClass: "file-tag-doc"   },
  rtf:  { icon: <FileWordOutlined />,  color: "#1890ff", label: "RTF",      tagClass: "file-tag-doc"   },
  xlsx: { icon: <FileExcelOutlined />, color: "#52c41a", label: "XLSX",     tagClass: "file-tag-excel" },
  xls:  { icon: <FileExcelOutlined />, color: "#52c41a", label: "XLS",      tagClass: "file-tag-excel" },
  ods:  { icon: <FileExcelOutlined />, color: "#52c41a", label: "ODS",      tagClass: "file-tag-excel" },
  csv:  { icon: <FileExcelOutlined />, color: "#52c41a", label: "CSV",      tagClass: "file-tag-excel" },
  pptx: { icon: <FilePptOutlined />,   color: "#fa8c16", label: "PPTX",     tagClass: "file-tag-ppt"   },
  ppt:  { icon: <FilePptOutlined />,   color: "#fa8c16", label: "PPT",      tagClass: "file-tag-ppt"   },
  odp:  { icon: <FilePptOutlined />,   color: "#fa8c16", label: "ODP",      tagClass: "file-tag-ppt"   },
  txt:  { icon: <FileTextOutlined />,  color: "#8c8c8c", label: "TXT",      tagClass: ""               },
};

/** Returns file type config with a fallback for unknown types. */
export function getFileTypeConfig(ext = "") {
  return FILE_TYPE_CONFIG[ext.toLowerCase()] ?? { icon: <FileOutlined />, color: "#8c8c8c", label: ext.toUpperCase(), tagClass: "" };
}

/** Returns file type config derived from a full filename. */
export function getFileTypeConfigByName(fileName = "") {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  return getFileTypeConfig(ext);
}

// ── Document status color/label map ─────────────────────────────────────────
export const DOC_STATUS = {
  completed:  { color: "success",    label: "Completed"  },
  processing: { color: "processing", label: "Processing" },
  pending:    { color: "warning",    label: "Pending"    },
  failed:     { color: "error",      label: "Failed"     },
};

// ── Upload queue status map (used in AppLayout + Upload page) ────────────────
export const UPLOAD_STATUS_META = {
  uploading:   { label: "Uploading",   color: "processing", stroke: "#1677ff" },
  processing:  { label: "OCR",         color: "warning",    stroke: "#fa8c16" },
  done:        { label: "Done",        color: "success",    stroke: "#52c41a" },
  error:       { label: "Failed",      color: "error",      stroke: "#ff4d4f" },
  interrupted: { label: "Interrupted", color: "default",    stroke: "#faad14" },
};

// ── Supported upload formats (used in Upload page) ──────────────────────────
export const SUPPORTED_FORMATS = [
  { type: "PDF",        extensions: ".pdf",                  color: "#ff4d4f", bg: "rgba(255,77,79,0.08)",   icon: <FilePdfOutlined /> },
  { type: "Images",     extensions: ".png .jpg .jpeg .tiff", color: "#13c2c2", bg: "rgba(19,194,194,0.08)",  icon: <FileImageOutlined /> },
  { type: "Word",       extensions: ".docx .doc .odt .rtf",  color: "#1890ff", bg: "rgba(24,144,255,0.08)",  icon: <FileWordOutlined /> },
  { type: "Excel",      extensions: ".xlsx .xls .ods .csv",  color: "#52c41a", bg: "rgba(82,196,26,0.08)",   icon: <FileExcelOutlined /> },
  { type: "PowerPoint", extensions: ".pptx .ppt .odp",       color: "#fa8c16", bg: "rgba(250,140,22,0.08)",  icon: <FilePptOutlined /> },
  { type: "Text",       extensions: ".txt",                  color: "#8c8c8c", bg: "rgba(140,140,140,0.08)", icon: <FileTextOutlined /> },
];

// ── Dashboard stat cards config ──────────────────────────────────────────────
export const STAT_CARDS = [
  { key: "total",     label: "Total Documents", accent: "#2F54EB", cls: "stat-card-blue",   bg: "rgba(47,84,235,0.12)",  icon: FolderOpenOutlined  },
  { key: "processed", label: "Processed",       accent: "#52c41a", cls: "stat-card-green",  bg: "rgba(82,196,26,0.12)",  icon: CheckCircleOutlined },
  { key: "pending",   label: "In Queue",         accent: "#faad14", cls: "stat-card-orange", bg: "rgba(250,173,20,0.12)", icon: ClockCircleOutlined },
  { key: "thisWeek",  label: "This Week",        accent: "#722ed1", cls: "stat-card-purple", bg: "rgba(114,46,209,0.12)", icon: CalendarOutlined    },
];

// ── Layout / responsive breakpoints ─────────────────────────────────────────
export const BREAKPOINTS = {
  MOBILE: 768,
  TABLET: 1024,
};

// ── Upload constraints ───────────────────────────────────────────────────────
export const UPLOAD_LIMITS = {
  MAX_SIZE_MB: 50,
  ACCEPTED_EXTENSIONS: ".pdf,.png,.jpg,.jpeg,.tiff,.tif,.bmp,.gif,.webp,.docx,.doc,.xlsx,.xls,.pptx,.ppt,.odt,.ods,.odp,.csv,.rtf,.txt",
  ACCEPTED_PATTERN: /\.(pdf|png|jpg|jpeg|tiff?|bmp|gif|webp|docx?|xlsx?|pptx?|odt|ods|odp|csv|rtf|txt)$/i,
};

// ── Avatar palette (used in AppLayout ProfileModal) ──────────────────────────
export const AVATAR_PALETTE = ["#1677ff", "#52c41a", "#fa8c16", "#722ed1", "#13c2c2", "#eb2f96"];
