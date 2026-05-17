/**
 * Application route paths — single source of truth.
 * Import ROUTES instead of hardcoding path strings.
 */
export const ROUTES = {
  ROOT:      "/",
  LOGIN:     "/login",
  REGISTER:  "/register",
  MFA_SETUP:   "/mfa-setup",
  MFA_VERIFY:  "/mfa-verify",
  UPLOAD:    "/upload",
  DOCUMENTS: "/documents",
  VIEWER:    "/viewer/:id",
  viewer:    (id) => `/viewer/${id}`,
  SCHEMAS:   "/schemas",
  RULES:     "/rules",
  WORKFLOWS: "/workflows",
  ACCURACY:  "/accuracy",
  TRAINING:  "/training",
  ADMIN:     "/admin",
  LLM_SETTINGS: "/settings/llm",
  NO_ACCESS: "/no-access",
  SSO_CALLBACK: "/sso-callback",
};
