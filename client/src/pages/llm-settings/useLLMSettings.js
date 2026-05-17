import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../../contexts/AuthContext";
import {
  getLLMConfig,
  saveLLMConfig,
  testLLMConnection,
  getOllamaModels,
} from "../../services/llmService";

const DEFAULT_CONFIG = {
  provider: "none",
  ollama_base_url: "http://localhost:11434",
  ollama_model: "llama3.2",
  anthropic_model: "claude-3-5-haiku-20241022",
  anthropic_api_key: "",
  fallback_threshold: 0.5,
  confidence_score: 0.8,
  timeout_seconds: 30,
  max_tokens: 2048,
  ocr_language: "eng",
};

export function useLLMSettings() {
  const { token } = useAuth();

  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [apiKeySaved, setApiKeySaved] = useState(false);
  const [ollamaModels, setOllamaModels] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);

  const [saveError, setSaveError] = useState(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [testResult, setTestResult] = useState(null); // {ok, latency_ms, model, error}

  // ── Load config on mount ───────────────────────────────────────────────────

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getLLMConfig(token);
      setApiKeySaved(data.api_key_saved ?? false);
      setConfig({
        provider: data.provider ?? "none",
        ollama_base_url: data.ollama_base_url ?? DEFAULT_CONFIG.ollama_base_url,
        ollama_model: data.ollama_model ?? DEFAULT_CONFIG.ollama_model,
        anthropic_model: data.anthropic_model ?? DEFAULT_CONFIG.anthropic_model,
        anthropic_api_key: "",  // never pre-fill; show saved indicator instead
        fallback_threshold: data.fallback_threshold ?? DEFAULT_CONFIG.fallback_threshold,
        confidence_score: data.confidence_score ?? DEFAULT_CONFIG.confidence_score,
        timeout_seconds: data.timeout_seconds ?? DEFAULT_CONFIG.timeout_seconds,
        max_tokens: data.max_tokens ?? DEFAULT_CONFIG.max_tokens,
        ocr_language: data.ocr_language ?? DEFAULT_CONFIG.ocr_language,
      });
    } catch (err) {
      setSaveError(`Failed to load config: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadConfig(); }, [loadConfig]);

  // ── Load Ollama models when provider changes (uses saved DB URL) ──────────────

  const loadOllamaModels = useCallback(async () => {
    if (config.provider !== "ollama") { setOllamaModels([]); return; }
    setLoadingModels(true);
    try {
      const data = await getOllamaModels(token);
      setOllamaModels(data.models ?? []);
    } catch {
      setOllamaModels([]);
    } finally {
      setLoadingModels(false);
    }
  }, [token, config.provider]);

  useEffect(() => { loadOllamaModels(); }, [loadOllamaModels]);

  // Refresh button: uses the current form URL so it works before saving
  const refreshModels = useCallback(async () => {
    if (config.provider !== "ollama") { setOllamaModels([]); return; }
    setLoadingModels(true);
    try {
      const data = await getOllamaModels(token, config.ollama_base_url);
      setOllamaModels(data.models ?? []);
    } catch {
      setOllamaModels([]);
    } finally {
      setLoadingModels(false);
    }
  }, [token, config.provider, config.ollama_base_url]);

  // ── Actions ────────────────────────────────────────────────────────────────

  const updateConfig = (patch) => setConfig((prev) => ({ ...prev, ...patch }));

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    try {
      const payload = { ...config };
      // Don't send empty string as the key — send null to keep existing
      if (!payload.anthropic_api_key) payload.anthropic_api_key = null;
      await saveLLMConfig(token, payload);
      setSaveSuccess(true);
      await loadConfig();
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testLLMConnection(token);
      setTestResult({ ...result, ok: true });
    } catch (err) {
      setTestResult({ ok: false, error: err.message });
    } finally {
      setTesting(false);
    }
  };

  return {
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
  };
}
