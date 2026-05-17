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
  ENGINE_CHECKING: "Checking",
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

// ── Schema Builder ───────────────────────────────────────────────────────────
export const SCHEMAS = {
  TITLE: "Schema Builder",
  SEARCH_PLACEHOLDER: "Search schemas…",
  CREATE_BTN: "Create Schema",
  IMPORT_BTN: "Import Guidelines",
  REFRESH_BTN: "Refresh",
  
  // Field types
  FIELD_TYPES: {
    STRING: "String",
    NUMBER: "Number",
    DATE: "Date",
  },
  
  // Field modal
  FIELD_MODAL: {
    ADD_TITLE: "Add Field",
    EDIT_TITLE: (name) => `Edit: ${name}`,
    SAVE_BTN: "Save Field",
    CANCEL_BTN: "Cancel",
    
    FIELD_NAME_LABEL: "Field name",
    FIELD_NAME_REQUIRED: "Required",
    FIELD_NAME_PATTERN: "Lowercase, digits, underscores only",
    FIELD_NAME_TOOLTIP: "Snake_case identifier, e.g. invoice_number",
    
    TYPE_LABEL: "Type",
    REQUIRED_LABEL: "Required field",
    REQUIRED_HINT: "Must be present in extracted data",
    
    ALIASES_LABEL: "Aliases",
    ALIASES_TOOLTIP: "Labels the extractor looks for in OCR text, e.g. 'Invoice No', 'Inv #'",
    ALIASES_PLACEHOLDER: "Type an alias and press Enter",
    
    VALIDATION_LABEL: "Validation rules (JSON)",
    VALIDATION_PLACEHOLDER: '{"min": 0, "max": 100}',
  },
  
  // Schema modal
  SCHEMA_MODAL: {
    NEW_TITLE: "Create Schema",
    EDIT_TITLE: "Edit Schema",
    SAVE_BTN: "Save Schema",
    CANCEL_BTN: "Cancel",
    
    NAME_LABEL: "Schema Name",
    NAME_PLACEHOLDER: "e.g., Form 1003, W-2, Pay Stub",
    NAME_REQUIRED: "Required",
    
    DESCRIPTION_LABEL: "Description",
    DESCRIPTION_PLACEHOLDER: "What this document type contains…",
    
    DOC_TYPE_LABEL: "Document Type Code",
    DOC_TYPE_PLACEHOLDER: "e.g., 1003, W2, PAYSTUB",
    DOC_TYPE_REQUIRED: "Required",
    DOC_TYPE_PATTERN: "Alphanumeric, dashes, underscores only",
    
    FIELDS_LABEL: "Fields",
    ADD_FIELD_BTN: "Add Field",
    NO_FIELDS: "No fields defined yet",
  },
  
  // Messages
  LOAD_ERROR: "Failed to load schemas",
  CREATE_SUCCESS: (name) => `Schema "${name}" created`,
  UPDATE_SUCCESS: (name) => `Schema "${name}" updated`,
  DELETE_SUCCESS: (name) => `Schema "${name}" deleted`,
  DELETE_ERROR: "Failed to delete schema",
  IMPORT_SUCCESS: "Guidelines imported successfully",
  IMPORT_ERROR: "Failed to import guidelines",
  
  // Delete confirmation
  DELETE_TITLE: "Delete Schema",
  DELETE_DESC: (name) => `Delete "${name}"? This cannot be undone.`,
  DELETE_BTN: "Delete",
  
  // Table
  TABLE: {
    NAME: "Name",
    DOC_TYPE: "Type",
    FIELDS: "Fields",
    CREATED: "Created",
    ACTIONS: "Actions",
    EDIT_TOOLTIP: "Edit schema",
    DELETE_TOOLTIP: "Delete schema",
    FIELD_COUNT: (n) => `${n} field${n !== 1 ? "s" : ""}`,
  },
};

// ── Rule Engine ───────────────────────────────────────────────────────────────
export const RULES = {
  TITLE: "Rule Engine",
  SEARCH_PLACEHOLDER: "Search rules…",
  CREATE_BTN: "Create Rule",
  IMPORT_BTN: "Import Guidelines",
  REFRESH_BTN: "Refresh",
  TEST_BTN: "Test Rules",
  DELETED_BTN: "Deleted Rules",
  
  // Operators
  OPERATORS: {
    EQUALS: "equals (==)",
    NOT_EQUALS: "not equals (!=)",
    GREATER: "greater than (>)",
    GREATER_EQ: "greater or eq (>=)",
    LESS: "less than (<)",
    LESS_EQ: "less or eq (<=)",
    IN: "in list",
    NOT_IN: "not in list",
    CONTAINS: "contains",
    STARTS_WITH: "starts with",
    ENDS_WITH: "ends with",
  },
  
  // Decisions
  DECISIONS: {
    APPROVE: "Approve",
    REJECT: "Reject",
    FLAG: "Flag",
    MANUAL_REVIEW: "Manual Review",
    PASS: "Pass",
  },
  
  // Conflict strategies
  CONFLICT_STRATEGIES: {
    PRIORITY: {
      LABEL: "Priority-based",
      DESC: "Lowest priority number wins",
    },
    ACTION_WEIGHTED: {
      LABEL: "Action-weighted",
      DESC: "Highest-severity action wins",
    },
    MOST_SPECIFIC: {
      LABEL: "Most specific",
      DESC: "Most conditions evaluated wins",
    },
    COMBINE: {
      LABEL: "Combine all",
      DESC: "Collect all matched actions",
    },
  },
  
  // Eval modes
  EVAL_MODES: {
    FIRST_MATCH: "First match only",
    ALL_MATCH: "Evaluate all",
  },
  
  // Rule modal
  RULE_MODAL: {
    NEW_TITLE: "Create Rule",
    EDIT_TITLE: "Edit Rule",
    SAVE_BTN: "Save Rule",
    CANCEL_BTN: "Cancel",
    
    NAME_LABEL: "Rule Name",
    NAME_PLACEHOLDER: "e.g., Income threshold check",
    NAME_REQUIRED: "Required",
    
    DOC_TYPE_LABEL: "Document Type",
    DOC_TYPE_PLACEHOLDER: "Select document type",
    DOC_TYPE_REQUIRED: "Required",
    
    DESCRIPTION_LABEL: "Description",
    DESCRIPTION_PLACEHOLDER: "What this rule does…",
    
    PRIORITY_LABEL: "Priority",
    PRIORITY_HINT: "Lower numbers = higher priority",
    
    DECISION_LABEL: "Decision",
    DECISION_REQUIRED: "Required",
    
    CONDITIONS_LABEL: "Conditions",
    ADD_CONDITION_BTN: "Add condition",
    ADD_GROUP_BTN: "Add group",
    REMOVE_CONDITION: "Remove condition",
    
    MATCH_ALL: "ALL",
    MATCH_ANY: "ANY",
    MATCH_ALL_HINT: "all conditions must be true",
    MATCH_ANY_HINT: "at least one must be true",
    MATCH_LABEL: "Match",
    
    FIELD_PLACEHOLDER: "Field",
    OPERATOR_PLACEHOLDER: "Operator",
    VALUE_PLACEHOLDER: "Value",
    
    ENABLED_LABEL: "Rule enabled",
    ENABLED_HINT: "Disabled rules are skipped during evaluation",
  },
  
  // Test panel
  TEST_PANEL: {
    TITLE: "Test Rules",
    DOC_TYPE_LABEL: "Document Type",
    INPUT_DATA_LABEL: "Input Data (JSON)",
    INPUT_DATA_PLACEHOLDER: '{"field": "value"}',
    RUN_BTN: "Run Test",
    CLEAR_BTN: "Clear",
    
    RESULTS_TITLE: "Results",
    MATCHED_RULES: (n) => `${n} rule${n !== 1 ? "s" : ""} matched`,
    NO_MATCHES: "No rules matched",
    FINAL_DECISION: "Final Decision",
    
    EVAL_MODE_LABEL: "Evaluation Mode",
    CONFLICT_STRATEGY_LABEL: "Conflict Strategy",
  },
  
  // Messages
  LOAD_ERROR: "Failed to load rules",
  CREATE_SUCCESS: (name) => `Rule "${name}" created`,
  UPDATE_SUCCESS: (name) => `Rule "${name}" updated`,
  DELETE_SUCCESS: (name) => `Rule "${name}" deleted`,
  RESTORE_SUCCESS: (name) => `Rule "${name}" restored`,
  PURGE_SUCCESS: (name) => `Rule "${name}" permanently deleted`,
  TOGGLE_SUCCESS: (name, enabled) => `Rule "${name}" ${enabled ? "enabled" : "disabled"}`,
  IMPORT_SUCCESS: "Guidelines imported successfully",
  TEST_ERROR: "Test failed",
  INVALID_JSON: "Invalid JSON in input data",
  
  // Delete confirmation
  DELETE_TITLE: "Delete Rule",
  DELETE_DESC: (name) => `Move "${name}" to deleted rules?`,
  PURGE_TITLE: "Permanently Delete",
  PURGE_DESC: (name) => `Permanently delete "${name}"? This cannot be undone.`,
  DELETE_BTN: "Delete",
  RESTORE_BTN: "Restore",
  PURGE_BTN: "Purge",
  
  // Table
  TABLE: {
    NAME: "Name",
    DOC_TYPE: "Type",
    PRIORITY: "Priority",
    DECISION: "Decision",
    CONDITIONS: "Conditions",
    STATUS: "Status",
    ACTIONS: "Actions",
    EDIT_TOOLTIP: "Edit rule",
    DELETE_TOOLTIP: "Delete rule",
    RESTORE_TOOLTIP: "Restore rule",
    PURGE_TOOLTIP: "Permanently delete",
    TEST_TOOLTIP: "Test this rule",
    ENABLED: "Enabled",
    DISABLED: "Disabled",
    CONDITION_COUNT: (n) => `${n} condition${n !== 1 ? "s" : ""}`,
  },
  
  // View modes
  VIEW_CARDS: "Cards",
  VIEW_LIST: "List",
  VIEW_TABLE: "Table",
};

// ── Workflow Builder ─────────────────────────────────────────────────────────
export const WORKFLOWS = {
  TITLE: "Workflow Builder",
  SEARCH_PLACEHOLDER: "Search workflows…",
  CREATE_BTN: "Create Workflow",
  SEED_FREDDIE_BTN: "Seed Freddie Mac",
  SEED_FANNIE_BTN: "Seed Fannie Mae",
  SEED_RESUME_BTN: "Seed Resume Eval",
  REFRESH_BTN: "Refresh",
  SAVE_BTN: "Save",
  CLOSE_BTN: "Close",
  
  // Node types
  NODE_TYPES: {
    RULE: "Rule",
    RULE_SET: "Rule Set",
    DECISION: "Decision",
    ACTION: "Action",
    HUMAN: "Human",
    END: "End",
    DOC_EVAL: "Doc Eval",
  },
  
  // Decision outcomes
  DECISIONS: {
    APPROVED: "APPROVED",
    APPROVED_UW: "APPROVED (UW)",
    DECLINED: "DECLINED",
    DECLINED_UW: "DECLINED (UW)",
    MANUAL_REVIEW: "MANUAL REVIEW",
    FLAGGED: "FLAGGED",
    PENDING_UW: "PENDING UW",
  },
  
  // Eval modes
  EVAL_MODES: {
    FIRST_MATCH: "First match only",
    ALL_MATCH: "Evaluate all rules",
  },
  
  // Conflict strategies
  CONFLICT_STRATEGIES: {
    PRIORITY: {
      LABEL: "Priority-based",
      DESC: "Lowest priority number wins",
    },
    ACTION_WEIGHTED: {
      LABEL: "Action-weighted",
      DESC: "Highest-severity action wins",
    },
    MOST_SPECIFIC: {
      LABEL: "Most specific",
      DESC: "Most conditions evaluated wins",
    },
    COMBINE: {
      LABEL: "Combine all",
      DESC: "Collect all matched actions",
    },
  },
  
  // Workflow modal
  WORKFLOW_MODAL: {
    NEW_TITLE: "Create Workflow",
    EDIT_TITLE: "Edit Workflow",
    SAVE_BTN: "Save Workflow",
    CANCEL_BTN: "Cancel",
    
    NAME_LABEL: "Workflow Name",
    NAME_PLACEHOLDER: "e.g., Loan Underwriting",
    NAME_REQUIRED: "Required",
    
    DESCRIPTION_LABEL: "Description",
    DESCRIPTION_PLACEHOLDER: "What this workflow does…",
    
    DOC_TYPE_LABEL: "Document Type",
    DOC_TYPE_PLACEHOLDER: "Select document type",
    
    ENABLED_LABEL: "Workflow enabled",
  },
  
  // Node editor
  NODE_EDITOR: {
    TITLE: "Node Properties",
    NODE_ID_LABEL: "Node ID",
    NODE_TYPE_LABEL: "Node Type",
    NODE_LABEL: "Label",
    NODE_LABEL_PLACEHOLDER: "Node label",
    
    RULE_CONFIG: "Rule Configuration",
    RULE_SELECT: "Select Rule",
    RULE_PLACEHOLDER: "Choose a rule",
    
    RULE_SET_CONFIG: "Rule Set Configuration",
    RULES_LABEL: "Rules",
    ADD_RULE_BTN: "Add Rule",
    EVAL_MODE_LABEL: "Evaluation Mode",
    CONFLICT_STRATEGY_LABEL: "Conflict Strategy",
    
    DECISION_CONFIG: "Decision Configuration",
    OUTCOME_LABEL: "Outcome",
    
    DOC_EVAL_CONFIG: "Document Evaluation",
    DOC_TYPE_LABEL: "Document Type",
    
    SAVE_BTN: "Save Changes",
    DELETE_NODE_BTN: "Delete Node",
  },
  
  // Execution panel
  EXEC_PANEL: {
    TITLE: "Execute Workflow",
    SELECT_DOC_LABEL: "Select Document",
    SELECT_DOC_PLACEHOLDER: "Choose a document",
    INPUT_DATA_LABEL: "Input Data (JSON)",
    INPUT_DATA_PLACEHOLDER: '{"field": "value"}',
    RUN_BTN: "Run Workflow",
    CLEAR_BTN: "Clear Results",
    
    RESULTS_TITLE: "Execution Results",
    STATUS: "Status",
    FINAL_RESULT: "Final Result",
    TRACE: "Execution Trace",
    UW_DECISION: "Underwriting Decision",
    DOC_EVALUATION: "Document Evaluation",
    RULES_EVALUATED: (n) => `${n} rules evaluated`,
    RULES_MATCHED: (n) => `${n} matched`,
    NO_RESULTS: "No execution results yet",
  },
  
  // Executions history
  EXEC_HISTORY: {
    TITLE: "Execution History",
    LOAD_BTN: "Load History",
    NO_HISTORY: "No executions yet",
    EXECUTED_AT: "Executed",
    STATUS: "Status",
    RESULT: "Result",
    VIEW_BTN: "View",
  },
  
  // Messages
  LOAD_ERROR: "Failed to load workflows",
  LOAD_DOCS_ERROR: "Failed to load documents",
  LOAD_RULES_ERROR: "Failed to load rules",
  LOAD_HISTORY_ERROR: "Failed to load execution history",
  CREATE_SUCCESS: (name) => `Workflow "${name}" created`,
  UPDATE_SUCCESS: (name) => `Workflow "${name}" saved`,
  DELETE_SUCCESS: (name) => `Workflow "${name}" deleted`,
  EXEC_SUCCESS: "Workflow executed successfully",
  EXEC_ERROR: (err) => `Execution failed: ${err}`,
  SEED_SUCCESS: (name) => `"${name}" workflow created`,
  SEED_ERROR: "Failed to seed workflow",
  INVALID_JSON: "Invalid JSON in input data",
  OCR_NOT_COMPLETE: "OCR must complete before extraction",
  
  // Delete confirmation
  DELETE_TITLE: "Delete Workflow",
  DELETE_DESC: (name) => `Delete workflow "${name}"? This cannot be undone.`,
  DELETE_BTN: "Delete",
  
  // Table
  TABLE: {
    NAME: "Name",
    DOC_TYPE: "Type",
    NODES: "Nodes",
    STATUS: "Status",
    CREATED: "Created",
    ACTIONS: "Actions",
    EDIT_TOOLTIP: "Edit workflow",
    DELETE_TOOLTIP: "Delete workflow",
    EXECUTE_TOOLTIP: "Execute workflow",
    NODE_COUNT: (n) => `${n} node${n !== 1 ? "s" : ""}`,
    ENABLED: "Enabled",
    DISABLED: "Disabled",
  },
  
  // GSE specific
  GSE: {
    FREDDIE_MAC: "Freddie Mac",
    FREDDIE_MAC_SUB: "Home Possible · LPA",
    FREDDIE_CODE: "FHLMC",
    
    FANNIE_MAE: "Fannie Mae",
    FANNIE_MAE_SUB: "HomeReady · DU",
    FANNIE_CODE: "FNMA",
  },
};

// ── Viewer ────────────────────────────────────────────────────────────────────
export const VIEWER = {
  TITLE: "Document Viewer",
  LOADING: "Loading document…",
  NOT_FOUND: "Document not found",
  ERROR: "An error occurred loading this document",
  BACK_BTN: "Back to Documents",
  
  // Toolbar
  SHOW_OCR_TOOLTIP: "Show OCR Panel",
  HIDE_OCR_TOOLTIP: "Hide OCR Panel",
  DOWNLOAD_PDF_TOOLTIP: "Download PDF",
  DOWNLOAD_TEXT_TOOLTIP: "Download Text",
  COPY_TEXT_TOOLTIP: "Copy to Clipboard",
  REPROCESS_TOOLTIP: "Reprocess OCR",
  EXTRACT_TOOLTIP: "Extract Data",
  
  // OCR Panel
  OCR_PANEL_TITLE: "OCR Text",
  OCR_STATUS_PENDING: "Pending",
  OCR_STATUS_PROCESSING: "Processing…",
  OCR_STATUS_COMPLETED: "Completed",
  OCR_STATUS_ERROR: "Error",
  OCR_EMPTY: "No OCR text available",
  
  // Preview
  PREVIEW_NOT_AVAILABLE: "Preview Not Available",
  PREVIEW_DESC: "This file type cannot be previewed in the browser.",
  DOWNLOAD_HINT: "Download to view on your device",
  
  // Messages
  COPY_SUCCESS: "Text copied to clipboard",
  COPY_ERROR: "Failed to copy text",
  REPROCESS_SUCCESS: "OCR reprocessed successfully",
  REPROCESS_ERROR: "Failed to reprocess OCR",
  EXTRACT_ERROR: "OCR must complete before extracting",
  LOAD_ERROR: "Failed to load OCR text",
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

// ── LLM / OCR Settings page ──────────────────────────────────────────────────

export const LLM_SETTINGS = {
  PAGE_TITLE: "LLM Settings",
  PAGE_SUBTITLE: "Configure an AI language model to improve extraction of low-confidence fields.",

  TESSERACT: {
    CARD_TITLE: "Tesseract OCR Engine",
    INSTALLED_TAG: "Installed",
    NOT_INSTALLED_TAG: "Not Installed",
    REFRESH_BTN: "Refresh",
    LANGUAGES_LABEL: "Available language packs:",
    NO_LANGUAGES: "No language packs found.",
    NOT_INSTALLED_MSG: "Tesseract is not installed on this server.",
    NOT_INSTALLED_DESC: "OCR processing requires Tesseract. Please install it and ensure it is in the system PATH.",
    LANGUAGE_LABEL: "Default OCR Language",
    LANGUAGE_PLACEHOLDER: "Select language",
    LANGUAGE_TOOLTIP: "Language used when processing uploaded documents. Must be an installed Tesseract language pack.",
  },

  PROVIDER: {
    CARD_TITLE: "AI Enhancement Provider",
    NONE: "None (disabled)",
    OLLAMA: "Ollama (local)",
    CLAUDE: "Claude (Anthropic)",
  },

  OLLAMA: {
    CARD_TITLE: "Ollama Configuration",
    URL_LABEL: "Ollama Base URL",
    MODEL_LABEL: "Model",
    MODEL_PLACEHOLDER: "Select or type model name",
    REFRESH_TITLE: "Refresh model list from Ollama",
    NO_MODELS_HINT: "No models found. Make sure Ollama is running at the URL above, then click Refresh.",
  },

  CLAUDE: {
    CARD_TITLE: "Anthropic Claude Configuration",
    API_KEY_LABEL: "API Key",
    API_KEY_PLACEHOLDER_EXISTING: "Leave blank to keep existing key",
    API_KEY_PLACEHOLDER_NEW: "API Key",
    MODEL_LABEL: "Model",
    KEY_SAVED_TAG: "Saved",
    KEY_SAVED_HINT: "A key is already stored — leave blank to keep it.",
  },

  ANTHROPIC_MODELS: [
    { value: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku (fast, cheap)" },
    { value: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet (balanced)" },
    { value: "claude-3-opus-20240229",     label: "Claude 3 Opus (most capable)" },
  ],

  ADVANCED: {
    PANEL_HEADER: "Advanced Settings",
    FALLBACK_LABEL: "Fallback threshold",
    FALLBACK_HELP: "Fields whose confidence is below this value will be sent to the LLM.",
    CONFIDENCE_LABEL: "LLM confidence score",
    CONFIDENCE_HELP: "Confidence assigned to values returned by the LLM.",
    TIMEOUT_LABEL: "Timeout (seconds)",
    MAX_TOKENS_LABEL: "Max tokens",
  },

  TEST: {
    SUCCESS: (model, latency) => `Connected to ${model} — ${latency} ms`,
    FAILURE: (error) => `Connection failed: ${error}`,
  },

  SAVE_SUCCESS: "Settings saved.",
  SAVE_BTN: "Save Settings",
  TEST_BTN: "Test Connection",
};
