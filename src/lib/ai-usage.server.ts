type AiOperation =
  | "chat"
  | "cv_suggest"
  | "cv_analyze"
  | "interview_start"
  | "interview_evaluate"
  | "interview_finalize";

const LIMITS: Record<AiOperation, { count: number; windowSeconds: number }> = {
  chat: { count: 20, windowSeconds: 60 },
  cv_suggest: { count: 10, windowSeconds: 60 },
  cv_analyze: { count: 3, windowSeconds: 60 * 60 },
  interview_start: { count: 3, windowSeconds: 60 * 60 },
  interview_evaluate: { count: 15, windowSeconds: 60 * 60 },
  interview_finalize: { count: 3, windowSeconds: 60 * 60 },
};

/** Atomic, shared rate and usage gate backed by the Supabase database. */
export async function consumeAiUsage(userId: string, operation: AiOperation): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const limit = LIMITS[operation];
  const { data, error } = await supabaseAdmin.rpc("consume_ai_usage", {
    p_user_id: userId,
    p_operation: operation,
    p_limit: limit.count,
    p_window_seconds: limit.windowSeconds,
  });
  if (error) throw new Error("AI usage limiter unavailable");
  return data === true;
}
