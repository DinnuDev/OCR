import { Alert } from "antd";

/**
 * ErrorAlert — a closable error Alert used across all auth pages.
 *
 * Props:
 *   message   – string; when falsy the alert is not rendered
 *   onClose   – callback called when the close button is clicked
 *   className – optional extra class name
 */
export default function ErrorAlert({ message, onClose, className = "auth-u-mb16" }) {
  if (!message) return null;
  return (
    <Alert
      type="error"
      message={message}
      closable
      onClose={onClose}
      className={className}
    />
  );
}
