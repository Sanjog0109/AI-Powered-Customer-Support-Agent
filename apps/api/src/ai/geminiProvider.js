import { GoogleGenAI } from '@google/genai';
import { config } from '../config/env.js';
import { AppError } from '../utils/errors.js';

/**
 * Real Google Gemini API provider using official @google/genai SDK.
 * Never falls back silently to mock mode on failure.
 */
export class GeminiProvider {
  constructor({ apiKey = config.geminiApiKey, model = config.geminiModel, timeoutMs = config.aiRequestTimeoutMs } = {}) {
    this.providerName = 'gemini';
    this.model = model;
    this.timeoutMs = timeoutMs;
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  /**
   * Executes one model turn (sending conversation contents and tool declarations).
   * Supports bounded timeout and transient retry for 429/5xx.
   */
  async generateContent({ systemInstruction, contents, tools }) {
    if (!this.client) {
      throw new AppError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'Gemini AI provider is selected but GEMINI_API_KEY is missing or not configured.'
      );
    }

    const maxAttempts = 2;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.client.models.generateContent({
          model: this.model,
          contents,
          config: {
            systemInstruction,
            temperature: 0.2,
            maxOutputTokens: 1024,
            tools: tools && tools.length > 0 ? [{ functionDeclarations: tools }] : undefined,
            abortSignal: controller.signal
          }
        });
        clearTimeout(timer);

        const functionCalls = Array.isArray(response?.functionCalls)
          ? response.functionCalls.map((fc) => ({
              name: fc.name,
              args: fc.args || {}
            }))
          : [];

        return {
          provider: 'gemini',
          model: this.model,
          text: response?.text || '',
          functionCalls,
          rawCandidateContent: response?.candidates?.[0]?.content || null,
          usage: response?.usageMetadata || null
        };
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        const status = err?.status || err?.statusCode;
        const isTransient = err?.name === 'AbortError' || status === 429 || (status >= 500 && status < 600);
        if (attempt < maxAttempts && isTransient) {
          await new Promise((resolve) => setTimeout(resolve, 400));
          continue;
        }
        break;
      }
    }

    const status = lastError?.status || lastError?.statusCode;
    if (lastError?.name === 'AbortError') {
      throw new AppError(504, 'AI_PROVIDER_TIMEOUT', 'The AI support assistant timed out. Your message was saved.');
    }
    if (status === 429) {
      throw new AppError(503, 'AI_PROVIDER_RATE_LIMITED', 'The AI support assistant is currently busy. Please retry shortly or request human support.');
    }
    throw new AppError(503, 'AI_PROVIDER_UNAVAILABLE', 'The AI support assistant is temporarily unavailable. Your message has been saved.');
  }
}
