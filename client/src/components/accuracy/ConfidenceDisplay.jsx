import {
  CheckCircleOutlined,
  EditOutlined,
  InfoCircleOutlined,
  SaveOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Badge,
  Button,
  Input,
  message,
  Modal,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useCallback, useState } from "react";
import {
  formatConfidence,
  getConfidenceColor,
  getConfidenceLabel,
  submitFeedback,
} from "../../services/accuracyService";
import "./ConfidenceBadge.css";

const { Text } = Typography;

/**
 * Display confidence score with color-coded badge
 */
export function ConfidenceBadge({ confidence, method, showLabel = false }) {
  if (confidence == null) return null;

  const color = getConfidenceColor(confidence);
  const label = getConfidenceLabel(confidence);

  return (
    <Tooltip
      title={
        <div>
          <div>Confidence: {formatConfidence(confidence)}</div>
          {method && <div>Method: {method}</div>}
        </div>
      }
    >
      <Tag color={color} className="confidence-badge">
        {showLabel ? `${label} (${formatConfidence(confidence)})` : formatConfidence(confidence)}
      </Tag>
    </Tooltip>
  );
}

/**
 * Field correction component with confidence display
 */
export function FieldWithConfidence({
  fieldName,
  value,
  confidence,
  method,
  candidates = [],
  documentId,
  documentType,
  onCorrectionSubmitted,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value || "");
  const [submitting, setSubmitting] = useState(false);

  const handleSaveCorrection = useCallback(async () => {
    if (editValue === value) {
      setIsEditing(false);
      return;
    }

    setSubmitting(true);
    try {
      await submitFeedback({
        document_id: documentId,
        document_type: documentType,
        corrections: [
          {
            field_name: fieldName,
            extracted_value: value,
            corrected_value: editValue,
          },
        ],
      });

      message.success("Correction submitted successfully! The ML model will learn from this.");
      setIsEditing(false);
      onCorrectionSubmitted?.(fieldName, editValue);
    } catch (error) {
      message.error(`Failed to submit correction: ${error.message}`);
    } finally {
      setSubmitting(false);
    }
  }, [editValue, value, documentId, documentType, fieldName, onCorrectionSubmitted]);

  const handleCancel = () => {
    setEditValue(value || "");
    setIsEditing(false);
  };

  return (
    <div className="field-with-confidence">
      <div className="field-value-row">
        {isEditing ? (
          <Space.Compact style={{ width: "100%" }}>
            <Input
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onPressEnter={handleSaveCorrection}
              autoFocus
            />
            <Button
              type="primary"
              icon={<SaveOutlined />}
              onClick={handleSaveCorrection}
              loading={submitting}
            >
              Save
            </Button>
            <Button onClick={handleCancel}>Cancel</Button>
          </Space.Compact>
        ) : (
          <>
            <Text copyable>{value || "-"}</Text>
            <Space>
              {confidence != null && <ConfidenceBadge confidence={confidence} method={method} />}
              <Button
                type="text"
                size="small"
                icon={<EditOutlined />}
                onClick={() => setIsEditing(true)}
                title="Correct this value"
              />
            </Space>
          </>
        )}
      </div>

      {candidates && candidates.length > 1 && !isEditing && (
        <div className="field-candidates">
          <Text type="secondary" style={{ fontSize: 12 }}>
            Other candidates:{" "}
            {candidates
              .filter((c) => c !== value)
              .slice(0, 3)
              .map((c, i) => (
                <Tag
                  key={i}
                  style={{ fontSize: 11, cursor: "pointer" }}
                  onClick={() => {
                    setEditValue(c);
                    setIsEditing(true);
                  }}
                >
                  {c}
                </Tag>
              ))}
          </Text>
        </div>
      )}
    </div>
  );
}

/**
 * Confidence summary for extraction result
 */
export function ConfidenceSummary({ confidenceData }) {
  if (!confidenceData || Object.keys(confidenceData).length === 0) {
    return null;
  }

  const confidences = Object.values(confidenceData)
    .map((c) => c.confidence)
    .filter((c) => c != null);

  if (confidences.length === 0) return null;

  const avgConfidence = confidences.reduce((a, b) => a + b, 0) / confidences.length;
  const lowConfidenceCount = confidences.filter((c) => c < 0.5).length;

  return (
    <div className="confidence-summary">
      <Space>
        <Tooltip title="Average confidence across all fields">
          <Tag color={getConfidenceColor(avgConfidence)} icon={<InfoCircleOutlined />}>
            Avg: {formatConfidence(avgConfidence)}
          </Tag>
        </Tooltip>

        {lowConfidenceCount > 0 && (
          <Tooltip title="Fields that may need review">
            <Tag color="warning" icon={<WarningOutlined />}>
              {lowConfidenceCount} field{lowConfidenceCount !== 1 ? "s" : ""} need review
            </Tag>
          </Tooltip>
        )}

        <Text type="secondary" style={{ fontSize: 12 }}>
          ML-enhanced extraction
        </Text>
      </Space>
    </div>
  );
}

/**
 * Bulk correction modal
 */
export function CorrectionModal({
  visible,
  documentId,
  documentType,
  extractedData,
  confidenceData,
  onClose,
  onSubmitted,
}) {
  const [corrections, setCorrections] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const handleFieldChange = (fieldName, newValue) => {
    setCorrections((prev) => ({
      ...prev,
      [fieldName]: newValue,
    }));
  };

  const handleSubmit = async () => {
    const correctionsList = Object.entries(corrections)
      .filter(([fieldName, correctedValue]) => correctedValue !== extractedData[fieldName])
      .map(([fieldName, correctedValue]) => ({
        field_name: fieldName,
        extracted_value: extractedData[fieldName],
        corrected_value: correctedValue,
      }));

    if (correctionsList.length === 0) {
      message.info("No changes to submit");
      return;
    }

    setSubmitting(true);
    try {
      await submitFeedback({
        document_id: documentId,
        document_type: documentType,
        corrections: correctionsList,
      });

      message.success(
        `${correctionsList.length} correction(s) submitted! The ML model will learn from this.`
      );
      onSubmitted?.(corrections);
      onClose();
    } catch (error) {
      message.error(`Failed to submit corrections: ${error.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Review & Correct Extracted Data"
      open={visible}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={submitting}
      width={700}
      okText="Submit Corrections"
    >
      <div style={{ marginBottom: 16 }}>
        <Text type="secondary">
          Review the extracted data and correct any errors. Your corrections help improve the ML
          model's accuracy.
        </Text>
      </div>

      {Object.entries(extractedData || {}).map(([fieldName, value]) => {
        const conf = confidenceData?.[fieldName];
        const currentValue = corrections[fieldName] ?? value;

        return (
          <div key={fieldName} style={{ marginBottom: 12 }}>
            <div style={{ marginBottom: 4 }}>
              <Space>
                <Text strong>{fieldName}:</Text>
                {conf && <ConfidenceBadge confidence={conf.confidence} method={conf.method} />}
              </Space>
            </div>
            <Input
              value={currentValue || ""}
              onChange={(e) => handleFieldChange(fieldName, e.target.value)}
              placeholder={`Enter ${fieldName}`}
              status={conf && conf.confidence < 0.5 ? "warning" : undefined}
            />
            {conf && conf.candidates && conf.candidates.length > 1 && (
              <div style={{ marginTop: 4 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Suggestions:{" "}
                  {conf.candidates
                    .filter((c) => c !== currentValue)
                    .slice(0, 3)
                    .map((c, i) => (
                      <Tag
                        key={i}
                        style={{ fontSize: 11, cursor: "pointer" }}
                        onClick={() => handleFieldChange(fieldName, c)}
                      >
                        {c}
                      </Tag>
                    ))}
                </Text>
              </div>
            )}
          </div>
        );
      })}
    </Modal>
  );
}
