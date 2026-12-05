import { loggedFetch } from "./server-logger";
import { GEMINI_DIRECT_MODEL, GEMINI_GATEWAY_MODEL } from "./ai-models";

const LOVABLE_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

/** Shared provider contract for every server-side model call. */
export async function callAiProvider(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options: { operation: string; maxTokens?: number; json?: boolean },
): Promise<{ response: Response; model: string; provider: string }> {
  const geminiKey = process.env.GOOGLE_GEMINI_API_KEY;
  const lovableKey = process.env.LOVABLE_API_KEY;
  const useDirect = !!geminiKey;
  if (!useDirect && !lovableKey) throw new Error("AI is not configured.");
  const model = useDirect ? GEMINI_DIRECT_MODEL : GEMINI_GATEWAY_MODEL;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (useDirect) headers.Authorization = `Bearer ${geminiKey}`;
  else headers["Lovable-API-Key"] = lovableKey!;
  const response = await loggedFetch(
    useDirect ? GEMINI_URL : LOVABLE_URL,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages,
        ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
    },
    {
      kind: "ai",
      op: options.operation,
      provider: useDirect ? "gemini-direct" : "lovable-ai-gateway",
      model,
    },
  );
  return { response, model, provider: useDirect ? "gemini-direct" : "lovable-ai-gateway" };
}
