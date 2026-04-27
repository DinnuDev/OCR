/**
 * All user-facing strings and labels — single source of truth.
 * Import from here instead of inlining text in components.
 */

export const APP = {
  NAME: "OCR Engine",
  TAGLINE: "OCR Document System",
};

// ── Auth pages ──────────────────────────────────────────────────────────────
export const AUTH = {
  LOGIN: {
    TITLE: "OCR Engine",
    SUBTITLE: "Sign in to your account",
    SUBMIT: "Sign In",
    FOOTER_NEW: "No account yet? ",
    FOOTER_INSTALL: "New installation? ",
    FOOTER_LINK: "Create account",
    USERNAME_PLACEHOLDER: "Username",
    PASSWORD_PLACEHOLDER: "Password",
    USERNAME_REQUIRED: "Please enter your username",
    PASSWORD_REQUIRED: "Please enter your password",
  },
  REGISTER: {
    TITLE: "Create Account",
    SUBTITLE: "Set up the admin account for OCR Engine",
    SUBMIT: "Create Account",
    FOOTER: "Already have an account? ",
    FOOTER_LINK: "Sign in",
    MFA_NOTICE: "You will be asked to set up an Authenticator app (TOTP) on the next step.",
    ACCOUNT_EXISTS_TITLE: "An account already exists.",
    ACCOUNT_EXISTS_DESC: "Only one admin account can be created. Please sign in instead.",
    USERNAME_REQUIRED: "Please enter a username",
    USERNAME_MIN: "At least 3 characters",
    PASSWORD_REQUIRED: "Please enter a password",
    PASSWORD_MIN: "Password must be at least 8 characters",
    CONFIRM_REQUIRED: "Please confirm your password",
    CONFIRM_MISMATCH: "Passwords do not match",
    USERNAME_PLACEHOLDER: "Username",
    PASSWORD_PLACEHOLDER: "Password",
    CONFIRM_PLACEHOLDER: "Confirm Password",
  },
  MFA_SETUP: {
    TITLE: "Set Up Authenticator",
    SUBTITLE: "Protect your account with two-factor authentication",
    STEP_SCAN: "Scan QR",
    STEP_VERIFY: "Verify",
    SCAN_INSTRUCTIONS: "Open Microsoft Authenticator (or any TOTP app), tap Add account → Other and scan the QR code.",
    CANT_SCAN: "Can't scan? Enter this key manually:",
    SECRET_LOADING: "Loading...",
    NEXT_BTN: "I've Scanned the QR Code →",
    BACK_BTN: "← Back",
    CONFIRM_BTN: "Confirm & Sign In",
    VERIFY_INSTRUCTIONS: "Enter the 6-digit code shown in your authenticator app to confirm setup.",
    COPY_SUCCESS: "Secret copied!",
  },
  MFA_VERIFY: {
    TITLE: "Two-Factor Authentication",
    SUBTITLE: APP.NAME,
    INSTRUCTIONS: "Open Microsoft Authenticator (or your TOTP app) and enter the 6-digit code shown for OCR Engine.",
    SUBMIT: "Verify Code",
    BACK: "← Back to Sign In",
  },
  OTP: {
    PLACEHOLDER: "000000",
    LENGTH_ERROR: "Please enter the 6-digit code.",
    INVALID_ERROR: "Invalid code. Please try again.",
  },
  GENERIC_ERROR: "Something went wrong.",
};

// ── No Access page ──────────────────────────────────────────────────────────
export const NO_ACCESS = {
  TITLE: "Access Denied",
  SUBTITLE: "You don't have permission to view this page.",
  BACK_BTN: "Go to Dashboard",
};

// ── Dashboard ───────────────────────────────────────────────────────────────
export const DASHBOARD = {
  ONBOARDING_TITLE: "Get started with OCR Document System",
  ONBOARDING_SUBTITLE: "Upload PDFs, images, or Office files and extract text instantly using Optical Character Recognition.",
  ONBOARDING_BTN: "Upload Your First Document",
  STEPS: [
    { num: 1, title: "Upload",  desc: "Drag and drop your documents" },
    { num: 2, title: "Process", desc: "OCR extracts text automatically" },
    { num: 3, title: "Review",  desc: "View and copy extracted text" },
  ],
  ENGINE_CARD_TITLE: "OCR Engine",
  RECENT_DOCS_TITLE: "Recent Documents",
  RECENT_DOCS_EMPTY: "No documents yet",
  OVERVIEW_TITLE: "Processing Overview",
  VIEW_ALL: "View All",
  UPLOAD_BTN: "Upload",
  LIBRARY_BTN: "Library",
  SCHEMAS_BTN: "Schemas",
  SUCCESS_LABEL: "Success",
  STORAGE_LABEL: "Storage Used",
  STORAGE_SUBLABEL: "of ~500 MB local storage",
  FILE_TYPES_LABEL: "File Types",
  FILE_TYPES_EMPTY: "No documents yet",
  ENGINE_SERVER_LABEL: "Server",
  ENGINE_TESSERACT_LABEL: "Tesseract",
  ENGINE_LANGS_LABEL: "Languages",
  ENGINE_LANGS_EMPTY: "None",
  ENGINE_STORAGE_LABEL: "Storage",
  ENGINE_ONLINE: "Online",
  ENGINE_OFFLINE: "Offline",
  ENGINE_CHECKING: "Checking\u2026",
  UPLOAD_MODAL_TITLE: "Upload Documents",
  UPLOAD_DROP_HINT: "Click or drag files here to upload",
  GREETING: {
    MORNING: "Good morning",
    AFTERNOON: "Good afternoon",
    EVENING: "Good evening",
  },
};

// ── Upload page ─────────────────────────────────────────────────────────────
export const UPLOAD = {
  TITLE: "Upload Documents",
  SUBTITLE: "Drop files to extract text with OCR — up to 50 MB each",
  DRAGGER_TITLE: "Drag & drop files here",
  DRAGGER_HINT: "or click to browse your computer",
  FORMATS_TITLE: "Supported Formats",
  TIPS_TITLE: "Tips for Best Results",
  QUEUE_TITLE: "Queue",
  VIEW_DOCS_BTN: "View Documents",
  TIPS: [
    { icon: "🔍", text: "Use 300+ DPI resolution for sharp scans" },
    { icon: "📐", text: "Align pages straight before scanning" },
    { icon: "🌗", text: "Ensure high contrast between text and background" },
    { icon: "✨", text: "Remove stains, shadows or marks from documents" },
  ],
  ERRORS: {
    UNSUPPORTED_TYPE: (name) => `${name} is not a supported file type`,
    TOO_LARGE: "File must be smaller than 50MB",
    UPLOAD_FAILED: (name, msg) => `${name} upload failed: ${msg}`,
    UPLOAD_SUCCESS: (name) => `${name} uploaded and processed successfully`,
    RESUME_MSG: (name) => `Resuming OCR for "${name}"…`,
    COMPLETE_MSG: (name) => `"${name}" processing complete`,
  },
};

// ── Documents page ──────────────────────────────────────────────────────────
export const DOCUMENTS = {
  TITLE: "Documents",
  SEARCH_PLACEHOLDER: "Search documents…",
  ALL_TYPES: "All Types",
  ALL_STATUSES: "All Statuses",
  LOAD_ERROR: "Failed to load documents",
  DELETE_CONFIRM: "Delete this document?",
  BULK_DELETE_CONFIRM: (n) => `Delete ${n} selected document${n > 1 ? "s" : ""}?`,
  OCR_INCOMPLETE_EXTRACT: "OCR must complete before extraction",
  OCR_INCOMPLETE_WORKFLOW: "OCR must complete before running a workflow",
  EXTRACT_TITLE: "Extract Fields",
  RUN_WORKFLOW_TITLE: "Run Workflow",
  WORKFLOWS_LOAD_ERROR: "Failed to load workflows",
  DOC_DATA_LOAD_ERROR: "Failed to load document data",
};

// ── Admin panel ─────────────────────────────────────────────────────────────
export const ADMIN = {
  TITLE: "Admin Panel",
  CREATE_USER_BTN: "Create User",
  SEARCH_PLACEHOLDER: "Search users…",
  DELETE_CONFIRM: (username) => `Delete user "${username}"?`,
};

// ── Shared / navigation labels ───────────────────────────────────────────────
export const NAV = {
  DASHBOARD: "Dashboard",
  UPLOAD: "Upload",
  DOCUMENTS: "Documents",
  VIEWER: "Document Viewer",
  SCHEMAS: "Schema Builder",
  RULES: "Rule Engine",
  WORKFLOWS: "Workflows",
  ADMIN: "Admin Panel",
  NO_ACCESS: "Access Denied",
};
