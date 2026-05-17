import {
  Alert,
  Badge,
  Button,
  Card,
  Collapse,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Slider,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import {
  ApiOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { useCallback, useEffect, useState } from "react";
import { checkHealth } from "../../services/documentService";
import { LLM_SETTINGS } from "../../constants/labels";
import { useLLMSettings } from "./useLLMSettings";
import "./LLMSettingsPage.css";

const { Title, Text } = Typography;

const { ANTHROPIC_MODELS } = LLM_SETTINGS;

export default function LLMSettingsPage() {
  const {
    config,
    apiKeySaved,
    ollamaModels,
    loading,
    saving,
    testing,
    loadingModels,
    saveError,
    saveSuccess,
    testResult,
    updateConfig,
    save,
    testConnection,
    refreshModels,
  } = useLLMSettings();

  const [tesseractHealth, setTesseractHealth] = useState(null);
  const [loadingTesseract, setLoadingTesseract] = useState(false);

  const loadTesseractStatus = useCallback(async () => {
    setLoadingTesseract(true);
    try {
      const data = await checkHealth();
      setTesseractHealth(data);
    } catch {
      setTesseractHealth(null);
    } finally {
      setLoadingTesseract(false);
    }
  }, []);

  useEffect(() => { loadTesseractStatus(); }, [loadTesseractStatus]);

  if (loading) {
    return (
      <div style={{ textAlign: "center", paddingTop: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  const ollamaModelOptions = ollamaModels.length
    ? ollamaModels.map((m) => ({ value: m, label: m }))
    : config.ollama_model
    ? [{ value: config.ollama_model, label: config.ollama_model }]
    : [];

  return (
    <div className="llm-settings-page">
      <Title level={3}>
        <ApiOutlined style={{ marginRight: 8 }} />
        {LLM_SETTINGS.PAGE_TITLE}
      </Title>
      <Text type="secondary">
        {LLM_SETTINGS.PAGE_SUBTITLE}
      </Text>

      {/* ── Tesseract OCR Engine ──────────────────────────────────── */}
      <Card
        className="section-card"
        style={{ marginTop: 20 }}
        title={
          <Space>
            <ThunderboltOutlined />
            {LLM_SETTINGS.TESSERACT.CARD_TITLE}
            {loadingTesseract ? (
              <Spin size="small" />
            ) : tesseractHealth?.tesseract?.installed ? (
              <Tag color="success" icon={<CheckCircleOutlined />}>{LLM_SETTINGS.TESSERACT.INSTALLED_TAG}</Tag>
            ) : (
              <Tag color="error" icon={<CloseCircleOutlined />}>{LLM_SETTINGS.TESSERACT.NOT_INSTALLED_TAG}</Tag>
            )}
          </Space>
        }
        extra={
          <Button size="small" icon={<ReloadOutlined />} onClick={loadTesseractStatus} loading={loadingTesseract}>
            {LLM_SETTINGS.TESSERACT.REFRESH_BTN}
          </Button>
        }
      >
        {tesseractHealth?.tesseract?.installed ? (
          <>
            <Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
              {LLM_SETTINGS.TESSERACT.LANGUAGES_LABEL}
            </Text>
            <Space wrap style={{ marginBottom: 16 }}>
              {(tesseractHealth.tesseract.languages || []).length > 0
                ? tesseractHealth.tesseract.languages.map((lang) => (
                    <Tag key={lang}>{lang}</Tag>
                  ))
                : <Text type="secondary">{LLM_SETTINGS.TESSERACT.NO_LANGUAGES}</Text>
              }
            </Space>
            <Form layout="vertical">
              <Form.Item
                label={LLM_SETTINGS.TESSERACT.LANGUAGE_LABEL}
                tooltip={LLM_SETTINGS.TESSERACT.LANGUAGE_TOOLTIP}
                style={{ marginBottom: 0 }}
              >
                <Select
                  style={{ width: 220 }}
                  value={config.ocr_language || "eng"}
                  onChange={(v) => updateConfig({ ocr_language: v })}
                  options={(tesseractHealth.tesseract.languages || [])
                    .filter((l) => l !== "osd")
                    .map((l) => ({ value: l, label: l }))}
                  placeholder={LLM_SETTINGS.TESSERACT.LANGUAGE_PLACEHOLDER}
                />
              </Form.Item>
            </Form>
          </>
        ) : (
          <Alert
            type="warning"
            showIcon
            message={LLM_SETTINGS.TESSERACT.NOT_INSTALLED_MSG}
            description={LLM_SETTINGS.TESSERACT.NOT_INSTALLED_DESC}
          />
        )}
      </Card>

      {/* ── Provider selector ─────────────────────────────────────── */}
      <Card className="section-card" style={{ marginTop: 16 }} title={LLM_SETTINGS.PROVIDER.CARD_TITLE}>
        <Radio.Group
          className="provider-radio-group"
          value={config.provider}
          onChange={(e) => updateConfig({ provider: e.target.value })}
          optionType="button"
          buttonStyle="solid"
        >
          <Radio.Button value="none">{LLM_SETTINGS.PROVIDER.NONE}</Radio.Button>
          <Radio.Button value="ollama">
            <Badge color="green" />
            &nbsp;{LLM_SETTINGS.PROVIDER.OLLAMA}
          </Radio.Button>
          <Radio.Button value="claude">
            <Badge color="purple" />
            &nbsp;{LLM_SETTINGS.PROVIDER.CLAUDE}
          </Radio.Button>
        </Radio.Group>
      </Card>

      {/* ── Ollama section ────────────────────────────────────────── */}
      {config.provider === "ollama" && (
        <Card className="section-card" title={LLM_SETTINGS.OLLAMA.CARD_TITLE}>
          <Form layout="vertical">
            <Form.Item label={LLM_SETTINGS.OLLAMA.URL_LABEL}>
              <Input
                value={config.ollama_base_url}
                onChange={(e) => updateConfig({ ollama_base_url: e.target.value })}
                placeholder="http://localhost:11434"
              />
            </Form.Item>
            <Form.Item label={LLM_SETTINGS.OLLAMA.MODEL_LABEL}>
              <div style={{ display: "flex", gap: 8 }}>
                <Select
                  style={{ flex: 1 }}
                  value={config.ollama_model}
                  onChange={(v) => updateConfig({ ollama_model: v })}
                  options={ollamaModelOptions}
                  loading={loadingModels}
                  showSearch
                  allowClear
                  placeholder={LLM_SETTINGS.OLLAMA.MODEL_PLACEHOLDER}
                />
                <Button
                  icon={<ReloadOutlined />}
                  onClick={refreshModels}
                  loading={loadingModels}
                  title={LLM_SETTINGS.OLLAMA.REFRESH_TITLE}
                />
              </div>
              {ollamaModels.length === 0 && !loadingModels && (
                <div className="api-key-hint">
                  {LLM_SETTINGS.OLLAMA.NO_MODELS_HINT}
                </div>
              )}
            </Form.Item>
          </Form>
        </Card>
      )}

      {/* ── Claude section ────────────────────────────────────────── */}
      {config.provider === "claude" && (
        <Card className="section-card" title={LLM_SETTINGS.CLAUDE.CARD_TITLE}>
          <Form layout="vertical">
            <Form.Item label={LLM_SETTINGS.CLAUDE.API_KEY_LABEL}>
              <Input.Password
                value={config.anthropic_api_key}
                onChange={(e) => updateConfig({ anthropic_api_key: e.target.value })}
                placeholder={apiKeySaved ? LLM_SETTINGS.CLAUDE.API_KEY_PLACEHOLDER_EXISTING : LLM_SETTINGS.CLAUDE.API_KEY_PLACEHOLDER_NEW}
              />
              {apiKeySaved && !config.anthropic_api_key && (
                <div className="api-key-hint">
                  <Tag color="green">{LLM_SETTINGS.CLAUDE.KEY_SAVED_TAG}</Tag> {LLM_SETTINGS.CLAUDE.KEY_SAVED_HINT}
                </div>
              )}
            </Form.Item>
            <Form.Item label={LLM_SETTINGS.CLAUDE.MODEL_LABEL}>
              <Select
                value={config.anthropic_model}
                onChange={(v) => updateConfig({ anthropic_model: v })}
                options={ANTHROPIC_MODELS}
              />
            </Form.Item>
          </Form>
        </Card>
      )}

      {/* ── Advanced settings ─────────────────────────────────────── */}
      {config.provider !== "none" && (
        <Collapse
          className="advanced-collapse"
          style={{ marginBottom: 20 }}
          items={[
            {
              key: "advanced",
              label: LLM_SETTINGS.ADVANCED.PANEL_HEADER,
              children: (
                <Form layout="vertical">
                  <Form.Item
                    label={LLM_SETTINGS.ADVANCED.FALLBACK_LABEL}
                    help={LLM_SETTINGS.ADVANCED.FALLBACK_HELP}
                  >
                    <div className="slider-row">
                      <Slider
                        min={0}
                        max={1}
                        step={0.05}
                        value={config.fallback_threshold}
                        onChange={(v) => updateConfig({ fallback_threshold: v })}
                      />
                      <InputNumber
                        min={0}
                        max={1}
                        step={0.05}
                        value={config.fallback_threshold}
                        onChange={(v) => updateConfig({ fallback_threshold: v })}
                      />
                    </div>
                  </Form.Item>
                  <Form.Item
                    label={LLM_SETTINGS.ADVANCED.CONFIDENCE_LABEL}
                    help={LLM_SETTINGS.ADVANCED.CONFIDENCE_HELP}
                  >
                    <div className="slider-row">
                      <Slider
                        min={0}
                        max={1}
                        step={0.05}
                        value={config.confidence_score}
                        onChange={(v) => updateConfig({ confidence_score: v })}
                      />
                      <InputNumber
                        min={0}
                        max={1}
                        step={0.05}
                        value={config.confidence_score}
                        onChange={(v) => updateConfig({ confidence_score: v })}
                      />
                    </div>
                  </Form.Item>
                  <Form.Item label={LLM_SETTINGS.ADVANCED.TIMEOUT_LABEL}>
                    <InputNumber
                      min={5}
                      max={300}
                      value={config.timeout_seconds}
                      onChange={(v) => updateConfig({ timeout_seconds: v })}
                    />
                  </Form.Item>
                  <Form.Item label={LLM_SETTINGS.ADVANCED.MAX_TOKENS_LABEL}>
                    <InputNumber
                      min={256}
                      max={8192}
                      step={256}
                      value={config.max_tokens}
                      onChange={(v) => updateConfig({ max_tokens: v })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      )}

      {/* ── Test connection result ─────────────────────────────────── */}
      {testResult && (
        <Alert
          className="test-result"
          type={testResult.ok ? "success" : "error"}
          message={
            testResult.ok
              ? LLM_SETTINGS.TEST.SUCCESS(testResult.model, testResult.latency_ms)
              : LLM_SETTINGS.TEST.FAILURE(testResult.error)
          }
          showIcon
          style={{ marginBottom: 16 }}
        />
      )}

      {/* ── Save feedback ─────────────────────────────────────────── */}
      {saveError && (
        <Alert type="error" message={saveError} showIcon style={{ marginBottom: 16 }} />
      )}
      {saveSuccess && (
        <Alert type="success" message={LLM_SETTINGS.SAVE_SUCCESS} showIcon style={{ marginBottom: 16 }} />
      )}

      {/* ── Footer actions ─────────────────────────────────────────── */}
      <div className="footer-actions">
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={saving}
          onClick={save}
        >
          {LLM_SETTINGS.SAVE_BTN}
        </Button>
        {config.provider !== "none" && (
          <Button
            icon={<ThunderboltOutlined />}
            loading={testing}
            onClick={testConnection}
          >
            {LLM_SETTINGS.TEST_BTN}
          </Button>
        )}
      </div>
    </div>
  );
}
