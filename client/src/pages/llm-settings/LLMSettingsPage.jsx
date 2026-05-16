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
  Spin,
  Tag,
  Typography,
} from "antd";
import {
  ApiOutlined,
  ReloadOutlined,
  SaveOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { useLLMSettings } from "./useLLMSettings";
import "./LLMSettingsPage.css";

const { Title, Text } = Typography;
const { Panel } = Collapse;

const ANTHROPIC_MODELS = [
  { value: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku (fast, cheap)" },
  { value: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet (balanced)" },
  { value: "claude-3-opus-20240229", label: "Claude 3 Opus (most capable)" },
];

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
        LLM Settings
      </Title>
      <Text type="secondary">
        Configure an AI language model to improve extraction of low-confidence fields.
      </Text>

      {/* ── Provider selector ─────────────────────────────────────── */}
      <Card className="section-card" style={{ marginTop: 20 }} title="Provider">
        <Radio.Group
          className="provider-radio-group"
          value={config.provider}
          onChange={(e) => updateConfig({ provider: e.target.value })}
          optionType="button"
          buttonStyle="solid"
        >
          <Radio.Button value="none">None (disabled)</Radio.Button>
          <Radio.Button value="ollama">
            <Badge color="green" />
            &nbsp;Ollama (local)
          </Radio.Button>
          <Radio.Button value="claude">
            <Badge color="purple" />
            &nbsp;Claude (Anthropic)
          </Radio.Button>
        </Radio.Group>
      </Card>

      {/* ── Ollama section ────────────────────────────────────────── */}
      {config.provider === "ollama" && (
        <Card className="section-card" title="Ollama Configuration">
          <Form layout="vertical">
            <Form.Item label="Ollama Base URL">
              <Input
                value={config.ollama_base_url}
                onChange={(e) => updateConfig({ ollama_base_url: e.target.value })}
                placeholder="http://localhost:11434"
              />
            </Form.Item>
            <Form.Item label="Model">
              <div style={{ display: "flex", gap: 8 }}>
                <Select
                  style={{ flex: 1 }}
                  value={config.ollama_model}
                  onChange={(v) => updateConfig({ ollama_model: v })}
                  options={ollamaModelOptions}
                  loading={loadingModels}
                  showSearch
                  allowClear
                  placeholder="Select or type model name"
                />
                <Button
                  icon={<ReloadOutlined />}
                  onClick={refreshModels}
                  loading={loadingModels}
                  title="Refresh model list from Ollama"
                />
              </div>
              {ollamaModels.length === 0 && !loadingModels && (
                <div className="api-key-hint">
                  No models found. Make sure Ollama is running at the URL above, then click Refresh.
                </div>
              )}
            </Form.Item>
          </Form>
        </Card>
      )}

      {/* ── Claude section ────────────────────────────────────────── */}
      {config.provider === "claude" && (
        <Card className="section-card" title="Anthropic Claude Configuration">
          <Form layout="vertical">
            <Form.Item label="API Key">
              <Input.Password
                value={config.anthropic_api_key}
                onChange={(e) => updateConfig({ anthropic_api_key: e.target.value })}
                placeholder={apiKeySaved ? "Leave blank to keep existing key" : "sk-ant-…"}
              />
              {apiKeySaved && !config.anthropic_api_key && (
                <div className="api-key-hint">
                  <Tag color="green">Saved</Tag> A key is already stored — leave blank to keep it.
                </div>
              )}
            </Form.Item>
            <Form.Item label="Model">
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
        <Collapse className="advanced-collapse" style={{ marginBottom: 20 }}>
          <Panel header="Advanced Settings" key="advanced">
            <Form layout="vertical">
              <Form.Item
                label="Fallback threshold"
                help="Fields whose confidence is below this value will be sent to the LLM."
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
                label="LLM confidence score"
                help="Confidence assigned to values returned by the LLM."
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
              <Form.Item label="Timeout (seconds)">
                <InputNumber
                  min={5}
                  max={300}
                  value={config.timeout_seconds}
                  onChange={(v) => updateConfig({ timeout_seconds: v })}
                />
              </Form.Item>
              <Form.Item label="Max tokens">
                <InputNumber
                  min={256}
                  max={8192}
                  step={256}
                  value={config.max_tokens}
                  onChange={(v) => updateConfig({ max_tokens: v })}
                />
              </Form.Item>
            </Form>
          </Panel>
        </Collapse>
      )}

      {/* ── Test connection result ─────────────────────────────────── */}
      {testResult && (
        <Alert
          className="test-result"
          type={testResult.ok ? "success" : "error"}
          message={
            testResult.ok
              ? `Connected to ${testResult.model} — ${testResult.latency_ms} ms`
              : `Connection failed: ${testResult.error}`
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
        <Alert type="success" message="Settings saved." showIcon style={{ marginBottom: 16 }} />
      )}

      {/* ── Footer actions ─────────────────────────────────────────── */}
      <div className="footer-actions">
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={saving}
          onClick={save}
        >
          Save Settings
        </Button>
        {config.provider !== "none" && (
          <Button
            icon={<ThunderboltOutlined />}
            loading={testing}
            onClick={testConnection}
          >
            Test Connection
          </Button>
        )}
      </div>
    </div>
  );
}
