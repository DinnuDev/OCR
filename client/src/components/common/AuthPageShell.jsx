import { Card } from "antd";
import "./auth.css";

/**
 * AuthPageShell — shared wrapper for all authentication pages.
 *
 * Renders the full-viewport background, glow orb, and centred card.
 *
 * Props:
 *   children  – card body content
 *   cardSize  – "sm" (400px, default) | "md" (440px) for MFA setup
 */
export default function AuthPageShell({ children, cardSize = "sm" }) {
  return (
    <div className="auth-page">
      <div className="auth-glow" />
      <Card
        className={`auth-card auth-card--${cardSize}`}
        bordered={false}
      >
        {children}
      </Card>
    </div>
  );
}
