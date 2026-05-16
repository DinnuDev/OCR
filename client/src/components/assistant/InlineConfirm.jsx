import { ExclamationCircleOutlined } from "@ant-design/icons";
import { Button } from "antd";
import { useState } from "react";
import "./assistant.css";

/**
 * Inline Yes/Cancel confirmation card rendered inside a chat bubble.
 * `onConfirm` and `onCancel` are callbacks (no external state needed).
 */
export default function InlineConfirm({
  question,
  yesLabel = "Confirm",
  noLabel = "Cancel",
  onConfirm,
  onCancel,
  danger = true,
}) {
  const [done, setDone] = useState(false);
  const [choice, setChoice] = useState(null);

  function handleConfirm() {
    setDone(true);
    setChoice("yes");
    onConfirm?.();
  }

  function handleCancel() {
    setDone(true);
    setChoice("no");
    onCancel?.();
  }

  if (done) {
    return (
      <div className="asst-confirm-card" style={{ opacity: 0.6 }}>
        <div className="asst-confirm-question">
          <ExclamationCircleOutlined className="asst-confirm-question-icon" />
          <span>{question}</span>
        </div>
        <div style={{ fontSize: 12, color: "var(--color-success)" }}>
          {choice === "yes" ? `✓ ${yesLabel}` : `✗ ${noLabel}`}
        </div>
      </div>
    );
  }

  return (
    <div className="asst-confirm-card">
      <div className="asst-confirm-question">
        <ExclamationCircleOutlined className="asst-confirm-question-icon" />
        <span>{question}</span>
      </div>
      <div className="asst-confirm-btns">
        <Button
          type="default"
          size="small"
          onClick={handleCancel}
          style={{ borderRadius: 8 }}
        >
          {noLabel}
        </Button>
        <Button
          type="primary"
          size="small"
          danger={danger}
          onClick={handleConfirm}
          style={{ borderRadius: 8 }}
        >
          {yesLabel}
        </Button>
      </div>
    </div>
  );
}
