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
  TITLE: "User Management",
  USER_COUNT: (count) => `${count} user${count !== 1 ? "s" : ""}`,
  SEARCH_PLACEHOLDER: "Search by name or email…",
  SYNC_DATA_BTN: "Sync Data",
  SYNC_DATA_TOOLTIP: "Reload schemas, rules, and workflows from JSON files",
  REFRESH_BTN: "Refresh",
  ADD_USER_BTN: "Add User",
  DELETE_CONFIRM_TITLE: (username) => `Delete "${username}"?`,
  DELETE_CONFIRM_DESC: "This action cannot be undone.",
  DELETE_BTN: "Delete",
  DELETE_TOOLTIP: "Delete",
  DELETE_SELF_TOOLTIP: "Cannot delete yourself",
  EDIT_TOOLTIP: "Edit",
  
  // Sync messages
  SYNC_LOADING: "Syncing schemas, rules, and workflows from JSON files...",
  SYNC_SUCCESS: (schemas, rules, workflows) => 
    `Synced successfully! Schemas: ${schemas}, Rules: ${rules}, Workflows: ${workflows}`,
  SYNC_ERROR_WITH_DETAILS: (errors) => `Sync completed with errors: ${errors}`,
  SYNC_ERROR_GENERIC: "Failed to sync data from JSON files.",
  LOAD_ERROR: "Failed to load users.",
  CREATE_SUCCESS: (username) => `User "${username}" created.`,
  UPDATE_SUCCESS: (username) => `User "${username}" updated.`,
  DELETE_SUCCESS: (username) => `User "${username}" deleted.`,
  DELETE_ERROR: "Delete failed.",
  SAVE_ERROR: "Failed to save user.",
  TOGGLE_ACTIVE_SUCCESS: (username, isActive) => `${username} ${isActive ? "deactivated" : "activated"}.`,
  TOGGLE_ACTIVE_ERROR: "Update failed.",
  AVATAR_TOO_LARGE: "Image too large — max 600KB.",
  
  // Table columns
  TABLE: {
    USER: "User",
    YOU_TAG: "You",
    CONTACT: "Contact",
    ROLES: "Roles",
    PAGE_ACCESS: "Page Access",
    MFA: "MFA",
    STATUS: "Status",
    JOINED: "Joined",
    ACTIONS: "",
    YOU_TAG: "You",
    NO_CONTACT: "—",
    FULL_ACCESS: "Full access",
    NO_PAGES: "None",
    MFA_ON: "On",
    MFA_OFF: "Off",
    PAGES_COUNT: (n) => `${n} page${n !== 1 ? "s" : ""}`,
    TOGGLE_ACTIVE_TOOLTIP: (isSelf) => isSelf ? "Cannot deactivate yourself" : "",
  },
  
  // Page route labels
  PAGE_ROUTES: {
    DASHBOARD: "Dashboard",
    UPLOAD: "Upload",
    DOCUMENTS: "Documents",
    SCHEMAS: "Schema Builder",
    RULES: "Rule Engine",
    WORKFLOWS: "Workflows",
  },
  
  // Role definitions
  ROLES: {
    ADMIN: {
      LABEL: "Admin",
      DESCRIPTION: "Full system access",
    },
    USER: {
      LABEL: "User",
      DESCRIPTION: "Custom page access",
    },
  },
  
  // User modal
  MODAL: {
    NEW_TITLE: "Create New User",
    EDIT_TITLE: "Edit User",
    NEW_USER_FALLBACK: "New User",
    NO_ROLE_ASSIGNED: "No role assigned",
    NEW_BADGE: "New",
    EDIT_BADGE: "Edit",
    UPLOAD_AVATAR_TOOLTIP: "Click to upload a profile photo",
    REMOVE_PHOTO_BTN: "Remove photo",
    
    SECTIONS: {
      ACCOUNT: "Account",
      PERSONAL: "Personal Information",
      ACCESS: "Access & Permissions",
      STATUS: "Account Status",
    },
    
    ADMIN_ALERT: {
      TITLE: "Admin — Full System Access",
      DESC_BOTH_ROLES: "In admin mode: unrestricted access to all pages. Configure page access below for user mode.",
      DESC_ADMIN_ONLY: "Admins have unrestricted access to all pages and features.",
    },
    
    FIELDS: {
      USERNAME: "Username",
      USERNAME_PLACEHOLDER: "e.g. jane.doe or jane@example.com",
      USERNAME_REQUIRED: "Required.",
      USERNAME_MIN: "Minimum 3 characters.",
      USERNAME_PATTERN: "Letters, numbers, . _ - @ only.",
      
      PASSWORD: "Password",
      PASSWORD_PLACEHOLDER: "Min 8 characters",
      PASSWORD_REQUIRED: "Required.",
      PASSWORD_MIN: "Minimum 8 characters.",
      
      NEW_PASSWORD: "New Password",
      NEW_PASSWORD_PLACEHOLDER: "Leave blank to keep current",
      NEW_PASSWORD_HINT: "Leave blank to keep the current password.",
      
      DISPLAY_NAME: "Display Name",
      DISPLAY_NAME_PLACEHOLDER: "e.g. Jane Doe",
      DISPLAY_NAME_HINT: "Shown as avatar label and in the sidebar. Defaults to First + Last name.",
      
      FIRST_NAME: "First Name",
      FIRST_NAME_PLACEHOLDER: "First name",
      
      LAST_NAME: "Last Name",
      LAST_NAME_PLACEHOLDER: "Last name",
      
      EMAIL: "Email Address",
      EMAIL_PLACEHOLDER: "user@example.com",
      EMAIL_INVALID: "Enter a valid email address.",
      
      PHONE: "Phone Number",
      PHONE_PLACEHOLDER: "+1 555 000 0000",
      
      ROLE: "Role",
      
      PAGE_ACCESS: "Page Access",
      PAGE_ACCESS_USER_MODE_TAG: "User mode only",
      PAGE_ACCESS_HINT: "— select which pages this user can visit",
      PAGE_ACCESS_SELECTED: (selected, total) => `${selected} / ${total} pages selected`,
      
      SELECT_ALL_BTN: "Select all",
      DESELECT_ALL_BTN: "Deselect all",
      
      ACCOUNT_STATUS_SELF: "Your Account",
      ACCOUNT_STATUS: "Account Active",
      ACCOUNT_STATUS_SELF_HINT: "You cannot deactivate your own account.",
      ACCOUNT_STATUS_HINT: "Inactive users cannot sign in.",
      
      ACTIVE: "Active",
      INACTIVE: "Inactive",
      
      MFA: "Multi-Factor Authentication",
      MFA_HINT: "When disabled this user can log in with password only.",
      MFA_REQUIRED: "Required",
      MFA_OFF: "Off",
    },
    
    CANCEL_BTN: "Cancel",
    CREATE_BTN: "Create User",
    SAVE_BTN: "Save Changes",
  },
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
