import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const listMyCredentials = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("user_credentials")
      .select("*")
      .eq("user_id", userId)
      .order("verified_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const submitQuiz = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      moduleId: z.string().uuid(),
      answers: z.record(z.string().uuid(), z.string().min(1).max(1000)).refine(
        (answers) => Object.keys(answers).length <= 25,
        "Submit no more than 25 answers at a time.",
      ),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: mod, error: moduleError } = await supabase
      .from("learning_modules")
      .select("id, title")
      .eq("id", data.moduleId)
      .maybeSingle();
    if (moduleError) throw new Error(moduleError.message);
    if (!mod) throw new Error("Module not found");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("grade_module_quiz", {
      p_user_id: userId,
      p_module_id: data.moduleId,
      p_answers: data.answers,
      p_attempt_limit: 3,
      p_window_seconds: 86_400,
    });
    if (error) throw new Error(error.message);
    const graded = z.object({
      score: z.number(),
      correct: z.number(),
      total: z.number(),
      passed: z.boolean(),
      credential_id: z.string().uuid().nullable(),
    }).parse(result);
    return { ...graded, credentialId: graded.credential_id };
  });
