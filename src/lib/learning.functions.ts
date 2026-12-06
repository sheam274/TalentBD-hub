import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabase as publicClient } from "@/integrations/supabase/client";
import { z } from "zod";

export const listModulesPublic = createServerFn({ method: "GET" }).handler(async () => {
  const { data, error } = await publicClient
    .from("learning_modules")
    .select("id, discipline, section_slug, title, description, video_url")
    .order("discipline")
    .order("title");
  if (error) throw new Error(error.message);
  return data ?? [];
});

export const getModulePublic = createServerFn({ method: "GET" })
  .inputValidator((i: { discipline: string; slug: string }) => i)
  .handler(async ({ data }) => {
    const { data: mod, error } = await publicClient
      .from("learning_modules")
      .select("*")
      .eq("discipline", data.discipline)
      .eq("section_slug", data.slug)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!mod) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: quizzes } = await supabaseAdmin
      .from("skill_quizzes")
      .select("id, question, choices")
      .eq("module_id", mod.id);
    return { module: mod, quizzes: quizzes ?? [] };
  });

const moduleSchema = z.object({
  id: z.string().uuid().optional(),
  discipline: z.string().min(1),
  section_slug: z.string().min(1).regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  video_url: z.string().optional().nullable(),
  documentation_body: z.string().optional().nullable(),
});

export const adminUpsertModule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => moduleSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!roles?.some((r: { role: string }) => r.role === "admin")) throw new Error("Forbidden");
    const payload = { ...data, updated_at: new Date().toISOString(), created_by: userId };
    const { error } = data.id
      ? await supabase.from("learning_modules").update(payload).eq("id", data.id)
      : await supabase.from("learning_modules").insert(payload);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminDeleteModule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => i)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!roles?.some((r: { role: string }) => r.role === "admin")) throw new Error("Forbidden");
    const { error } = await supabase.from("learning_modules").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const examSlugs = {
  "bb-ad-it": ["networking", "databases", "operating-systems", "data-structures", "algorithms", "cybersecurity"],
  "govt-it": ["operating-systems", "networking", "databases", "web-development", "cybersecurity", "oop"],
  "big-tech": ["data-structures", "algorithms", "system-design", "oop", "competitive-programming"],
  all: [
    "networking", "databases", "operating-systems", "data-structures", "algorithms",
    "cybersecurity", "web-development", "system-design", "oop", "competitive-programming",
    "machine-learning", "cloud-devops", "git-github",
  ],
} as const;

const ExamKeySchema = z.enum(["bb-ad-it", "govt-it", "big-tech", "all"]);

export const startExamAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ exam: ExamKeySchema }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: mods, error: moduleError } = await supabaseAdmin
      .from("learning_modules")
      .select("id, discipline, section_slug, title")
      .in("section_slug", examSlugs[data.exam]);
    if (moduleError) throw new Error(moduleError.message);
    const matchingModules = (mods ?? []).filter((module) =>
      ["cse", "computer science"].includes(module.discipline.toLowerCase()),
    );
    const modIds = matchingModules.map((module) => module.id);
    if (modIds.length === 0) throw new Error("No exam questions are available.");
    const { data: qs, error: quizError } = await supabaseAdmin
      .from("skill_quizzes")
      .select("id, module_id, question, choices")
      .in("module_id", modIds);
    if (quizError) throw new Error(quizError.message);
    if (!qs?.length) throw new Error("No exam questions are available.");
    const byId = new Map(matchingModules.map((module) => [module.id, module]));
    const candidates = [...qs];
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const { data: attempts, error: attemptError } = await supabaseAdmin.rpc("start_exam_attempt", {
      p_user_id: context.userId,
      p_exam_key: data.exam,
      p_question_ids: candidates.slice(0, 25).map((question) => question.id),
      p_attempt_limit: 3,
      p_window_seconds: 86_400,
    });
    if (attemptError) throw new Error(attemptError.message);
    const activeAttempt = attempts?.[0];
    if (!activeAttempt) throw new Error("Unable to start an exam attempt.");
    const { data: attemptQuestions, error: questionError } = await supabaseAdmin
      .from("skill_quizzes")
      .select("id, module_id, question, choices")
      .in("id", activeAttempt.question_ids);
    if (questionError) throw new Error(questionError.message);
    const questionOrder = new Map(activeAttempt.question_ids.map((id, index) => [id, index]));
    const questions = (attemptQuestions ?? [])
      .sort((a, b) => (questionOrder.get(a.id) ?? 0) - (questionOrder.get(b.id) ?? 0))
      .map((question) => ({
        ...question,
        module_slug: byId.get(question.module_id)?.section_slug ?? "",
        module_title: byId.get(question.module_id)?.title ?? "",
      }));
    if (questions.length !== activeAttempt.question_ids.length) {
      throw new Error("The active exam attempt contains unavailable questions.");
    }
    return { attemptId: activeAttempt.attempt_id, questions };
  });

export const submitExamAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: unknown) =>
      z.object({
        attemptId: z.string().uuid(),
        answers: z.record(z.string().uuid(), z.string().min(1).max(1000)),
      }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("grade_exam_attempt", {
      p_user_id: context.userId,
      p_attempt_id: data.attemptId,
      p_answers: data.answers,
    });
    if (error) throw new Error(error.message);
    return z.object({
      score: z.number(),
      correct: z.number(),
      total: z.number(),
      passed: z.boolean(),
      results: z.record(z.string().uuid(), z.boolean()),
    }).parse(result);
  });
