import { Input } from "antd";
import { AUTH } from "../../constants/labels";

/**
 * OTPInput — 6-digit one-time-password input shared between MFASetup and
 * MFAVerify pages.
 *
 * Props:
 *   value      – controlled value string
 *   onChange   – called with the sanitised (digits-only, max 6 chars) value
 *   onConfirm  – called when the user presses Enter
 *   autoFocus  – boolean, default true
 *   disabled   – boolean
 */
export default function OTPInput({
  value,
  onChange,
  onConfirm,
  autoFocus = true,
  disabled = false,
}) {
  const handleChange = (e) => {
    const sanitised = e.target.value.replace(/\D/g, "").slice(0, 6);
    onChange(sanitised);
  };

  return (
    <Input
      className="auth-otp-input"
      placeholder={AUTH.OTP.PLACEHOLDER}
      value={value}
      onChange={handleChange}
      onPressEnter={onConfirm}
      size="large"
      maxLength={6}
      autoFocus={autoFocus}
      disabled={disabled}
    />
  );
}
