import { describe, expect, it } from "vitest";
import {
  SCHEMA_VERSION,
  validateHttpToolProviderConfig,
  validateLlmProviderConfig,
  validateSttProviderConfig,
  validateTtsProviderConfig,
} from "../src/index.js";

describe("SCHEMA_VERSION", () => {
  it("is the calendar-tagged wire-format contract version", () => {
    expect(SCHEMA_VERSION).toBe("2026-01");
  });
});

describe("validateLlmProviderConfig", () => {
  const validLlm = {
    schemaVersion: "2026-01",
    provider: "openai",
    model: "gpt-4.1",
  };

  it("accepts a valid LLM provider config (the PRD's llm node config shape)", () => {
    const result = validateLlmProviderConfig(validLlm);
    expect(result.valid).toBe(true);
    expect(result.data).toEqual(validLlm);
  });

  it("accepts the full optional field set", () => {
    const result = validateLlmProviderConfig({
      ...validLlm,
      temperature: 0.7,
      maxTokens: 1024,
      topP: 0.9,
      stream: true,
      baseUrl: "https://my-azure-endpoint.example.com",
      apiKeyEnvVar: "OPENAI_API_KEY",
    });
    expect(result.valid).toBe(true);
  });

  it("rejects a config missing required `model`", () => {
    const { model: _drop, ...missingModel } = validLlm;
    const result = validateLlmProviderConfig(missingModel);
    expect(result.valid).toBe(false);
    expect(result.errors?.some((e) => e.params?.missingProperty === "model")).toBe(true);
  });

  it("rejects temperature out of range", () => {
    const result = validateLlmProviderConfig({ ...validLlm, temperature: 3 });
    expect(result.valid).toBe(false);
  });

  it("rejects additional/unexpected properties", () => {
    const result = validateLlmProviderConfig({ ...validLlm, extra: "nope" });
    expect(result.valid).toBe(false);
  });

  it("accepts a config with systemPrompt set", () => {
    const result = validateLlmProviderConfig({
      ...validLlm,
      systemPrompt: "You are a helpful assistant.",
    });
    expect(result.valid).toBe(true);
  });

  it("accepts a config with systemPrompt omitted (optional)", () => {
    const result = validateLlmProviderConfig(validLlm);
    expect(result.valid).toBe(true);
    expect(result.data).not.toHaveProperty("systemPrompt");
  });
});

describe("validateSttProviderConfig", () => {
  it("accepts a minimal valid STT config", () => {
    const result = validateSttProviderConfig({ schemaVersion: "2026-01", provider: "deepgram" });
    expect(result.valid).toBe(true);
  });

  it("accepts a full STT config", () => {
    const result = validateSttProviderConfig({
      schemaVersion: "2026-01",
      provider: "openai",
      model: "whisper-1",
      language: "es-EC",
      sampleRateHz: 16000,
      apiKeyEnvVar: "OPENAI_API_KEY",
    });
    expect(result.valid).toBe(true);
  });

  it("rejects a sampleRateHz below the minimum", () => {
    const result = validateSttProviderConfig({
      schemaVersion: "2026-01",
      provider: "deepgram",
      sampleRateHz: 100,
    });
    expect(result.valid).toBe(false);
  });
});

describe("validateTtsProviderConfig", () => {
  const validTts = {
    schemaVersion: "2026-01",
    provider: "elevenlabs",
    model: "eleven_multilingual_v2",
    voice: "rachel",
  };

  it("accepts a valid TTS config", () => {
    const result = validateTtsProviderConfig(validTts);
    expect(result.valid).toBe(true);
  });

  it("rejects an invalid audio format enum value", () => {
    // `model` is included so the ONLY schema violation left is the invalid
    // `format` enum value — without it, this would pass for the wrong
    // reason now that `model` is REQUIRED (§4a-B).
    const result = validateTtsProviderConfig({ ...validTts, format: "flac" });
    expect(result.valid).toBe(false);
  });

  it("rejects a config missing required `model` (breaking-if-used, §4a-B)", () => {
    const { model: _drop, ...missingModel } = validTts;
    const result = validateTtsProviderConfig(missingModel);
    expect(result.valid).toBe(false);
    expect(result.errors?.some((e) => e.params?.missingProperty === "model")).toBe(true);
  });
});

describe("validateHttpToolProviderConfig", () => {
  const validTool = {
    schemaVersion: "2026-01",
    method: "POST",
    url: "https://api.example.com/webhook",
  };

  it("accepts a valid HTTP tool config", () => {
    const result = validateHttpToolProviderConfig(validTool);
    expect(result.valid).toBe(true);
  });

  it("accepts headers + authEnvVar + timeoutMs", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      headers: { "Content-Type": "application/json" },
      timeoutMs: 5000,
      authEnvVar: "MY_TOOL_TOKEN",
    });
    expect(result.valid).toBe(true);
  });

  it("rejects an invalid HTTP method", () => {
    const result = validateHttpToolProviderConfig({ ...validTool, method: "TRACE" });
    expect(result.valid).toBe(false);
  });

  it("rejects a malformed url", () => {
    const result = validateHttpToolProviderConfig({ ...validTool, url: "not-a-url" });
    expect(result.valid).toBe(false);
  });

  it("accepts an object body", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      body: { message: "{{text}}" },
    });
    expect(result.valid).toBe(true);
  });

  it("accepts a string body", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      body: "raw text body {{text}}",
    });
    expect(result.valid).toBe(true);
  });

  it("accepts a null body", () => {
    const result = validateHttpToolProviderConfig({ ...validTool, body: null });
    expect(result.valid).toBe(true);
  });

  it("accepts declarative bearer auth", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      auth: { type: "bearer", envVar: "MY_TOOL_TOKEN" },
    });
    expect(result.valid).toBe(true);
  });

  it("accepts declarative api-key-header auth with a header name", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      auth: { type: "api-key-header", envVar: "MY_TOOL_TOKEN", headerName: "X-Api-Key" },
    });
    expect(result.valid).toBe(true);
  });

  it("rejects api-key-header auth missing the required headerName", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      auth: { type: "api-key-header", envVar: "MY_TOOL_TOKEN" },
    });
    expect(result.valid).toBe(false);
  });

  it("rejects an unknown auth type", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      auth: { type: "basic", envVar: "MY_TOOL_TOKEN" },
    });
    expect(result.valid).toBe(false);
  });

  it("accepts responseMappings with dotted and indexed paths", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      responseMappings: [
        { path: "data.id", variable: "recordId" },
        { path: "items[0].sku", variable: "firstSku" },
      ],
    });
    expect(result.valid).toBe(true);
  });

  it("rejects a responseMappings entry with a malformed path (fails the schema's regex)", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      responseMappings: [{ path: "data..id", variable: "danger" }],
    });
    expect(result.valid).toBe(false);
  });

  it("rejects a responseMappings entry with an invalid target variable name", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      responseMappings: [{ path: "data.id", variable: "123-not-a-valid-identifier" }],
    });
    expect(result.valid).toBe(false);
  });

  it("accepts preserveText and replaceText output modes without outputVariable", () => {
    expect(validateHttpToolProviderConfig({ ...validTool, outputMode: "preserveText" }).valid).toBe(
      true,
    );
    expect(validateHttpToolProviderConfig({ ...validTool, outputMode: "replaceText" }).valid).toBe(
      true,
    );
  });

  it("accepts storeBody output mode when outputVariable is set", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      outputMode: "storeBody",
      outputVariable: "apiResult",
    });
    expect(result.valid).toBe(true);
  });

  it("rejects storeBody output mode without outputVariable", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      outputMode: "storeBody",
    });
    expect(result.valid).toBe(false);
  });

  it("accepts network policy fields (maxResponseBytes/followRedirects/maxRedirects/allowPrivateNetwork)", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      maxResponseBytes: 2048,
      followRedirects: true,
      maxRedirects: 5,
      allowPrivateNetwork: false,
    });
    expect(result.valid).toBe(true);
  });

  it("accepts retry and errorPolicy continue", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      retry: { maxRetries: 2, backoffMs: 100, retryOnStatuses: [503] },
      errorPolicy: { onNonSuccess: "continue", successStatuses: [200, 404] },
    });
    expect(result.valid).toBe(true);
  });

  it("rejects retry.maxRetries above 5", () => {
    const result = validateHttpToolProviderConfig({
      ...validTool,
      retry: { maxRetries: 9 },
    });
    expect(result.valid).toBe(false);
  });
});
