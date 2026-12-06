import { logEvent, loggedFetch } from "./server-logger";
import { GEMINI_DIRECT_MODEL, GEMINI_GATEWAY_MODEL } from "./ai-models";

const LOVABLE_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS_PER_PROVIDER = 2;

type Provider = {
  name: string;
  url: string;
  key: string;
  model: string;
  header: "Authorization" | "Lovable-API-Key";
};

type Usage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  cost_usd?: number;
};

function configuredRate(name: string): number | undefined {
  const value = process.env[name];
  if (!value) return undefined;
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 ? rate : undefined;
}

function estimateCost(provider: string, usage: Usage): number | null {
  const reported = usage.cost_usd;
  if (typeof reported === "number" && Number.isFinite(reported) && reported >= 0) return reported;

  const prefix = provider === "gemini-direct" ? "AI_GEMINI" : "AI_LOVABLE";
  const inputRate = configuredRate(`${prefix}_INPUT_COST_PER_MILLION`);
  const outputRate = configuredRate(`${prefix}_OUTPUT_COST_PER_MILLION`);
  if (inputRate === undefined || outputRate === undefined) return null;
  return (
    ((usage.prompt_tokens ?? 0) * inputRate + (usage.completion_tokens ?? 0) * outputRate) /
    1_000_000
  );
}

async function trackUsage(
  response: Response | null,
  details: { operation: string; provider: string; model: string; userId?: string; latencyMs: number },
) {
  let usage: Usage = {};
  if (response) {
    const body = await response.clone().json().catch(() => null);
    if (body?.usage && typeof body.usage === "object") usage = body.usage as Usage;
  }

  const row = {
    operation: details.operation,
    provider: details.provider,
    model: details.model,
    status_code: response?.status ?? 0,
    latency_ms: Math.max(0, Math.round(details.latencyMs)),
    input_tokens: Number.isInteger(usage.prompt_tokens) ? usage.prompt_tokens : null,
    output_tokens: Number.isInteger(usage.completion_tokens) ? usage.completion_tokens : null,
    cost_usd: estimateCost(details.provider, usage),
    user_id: details.userId ?? null,
  };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("ai_provider_usage").insert(row);
    if (error) throw new Error(error.message);
  } catch (error) {
    logEvent("ai", "warn", {
      phase: "usage_tracking_error",
      op: details.operation,
      provider: details.provider,
      error: error instanceof Error ? error.message : "Unknown usage tracking error",
    });
  }
}

function shouldFallback(status: number): boolean {
  return status === 401 || status === 402 || status === 403 || status === 408 || status === 425 || status === 429 || status >= 500;
}

function isRetryable(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

/** Shared provider contract with bounded retries, timeout, fallback and usage telemetry. */
export async function callAiProvider(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options: { operation: string; maxTokens?: number; json?: boolean; userId?: string },
): Promise<{ response: Response; model: string; provider: string }> {
  const geminiKey = process.env.GOOGLE_GEMINI_API_KEY;
  const lovableKey = process.env.LOVABLE_API_KEY;
  const providers: Provider[] = [];

  if (geminiKey) {
    providers.push({
      name: "gemini-direct",
      url: GEMINI_URL,
      key: geminiKey,
      model: GEMINI_DIRECT_MODEL,
      header: "Authorization",
    });
  }
  if (lovableKey) {
    providers.push({
      name: "lovable-ai-gateway",
      url: LOVABLE_URL,
      key: lovableKey,
      model: GEMINI_GATEWAY_MODEL,
      header: "Lovable-API-Key",
    });
  }
  if (providers.length === 0) throw new Error("AI is not configured.");

  let lastError: unknown;

  for (let providerIndex = 0; providerIndex < providers.length; providerIndex++) {
    const current = providers[providerIndex];
    const requestBody = JSON.stringify({
      model: current.model,
      messages,
      ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
      ...(options.json ? { response_format: { type: "json_object" } } : {}),
    });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    headers[current.header] = current.header === "Authorization" ? `Bearer ${current.key}` : current.key;
    let response: Response | null = null;
    const startedAt = Date.now();

    for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_PROVIDER; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        response = await loggedFetch(
          current.url,
          {
            method: "POST",
            headers,
            body: requestBody,
            signal: controller.signal,
          },
          {
            kind: "ai",
            op: options.operation,
            provider: current.name,
            model: current.model,
          },
        );
        if (!isRetryable(response.status) || attempt === MAX_ATTEMPTS_PER_PROVIDER - 1) break;
        await response.body?.cancel();
      } catch (error) {
        lastError = error;
        if (attempt === MAX_ATTEMPTS_PER_PROVIDER - 1) break;
      } finally {
        clearTimeout(timeout);
      }
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }

    if (response) {
      await trackUsage(response, {
        operation: options.operation,
        provider: current.name,
        model: current.model,
        userId: options.userId,
        latencyMs: Date.now() - startedAt,
      });
      if (response.ok || !shouldFallback(response.status) || providerIndex === providers.length - 1) {
        return { response, model: current.model, provider: current.name };
      }
      lastError = new Error(`AI provider ${current.name} returned ${response.status}`);
    } else {
      void trackUsage(null, {
        operation: options.operation,
        provider: current.name,
        model: current.model,
        userId: options.userId,
        latencyMs: Date.now() - startedAt,
      });
    }
  }

  throw lastError instanceof Error ? lastError : new Error("AI providers are temporarily unavailable.");
}
