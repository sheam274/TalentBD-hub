import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { logEvent } from "./server-logger";
import { callAiProvider } from "./ai-provider.server";
import { consumeAiUsage } from "./ai-usage.server";

const schema = z
  .object({
    field: z.enum([
      "skills",
      "coursework",
      "summary",
      "experience_bullets",
      "project_description",
      "awards",
      "certifications",
      "metrics",
    ]),
    context: z.record(z.string(), z.any()).optional(),
  })
  .superRefine((input, ctx) => {
    if (JSON.stringify(input.context ?? {}).length > 20_000) {
      ctx.addIssue({ code: "custom", message: "CV context is too large." });
    }
  });
const SuggestionsResponseSchema = z.object({
  suggestions: z.array(z.string().min(1).max(1000)).max(12),
});
const AnalysisResponseSchema = z.object({
  matchScore: z.number().min(0).max(100),
  atsScore: z.number().min(0).max(100),
  verdict: z.string().max(1000),
  matchedKeywords: z.array(z.string().max(200)).max(20),
  missingKeywords: z.array(z.string().max(200)).max(20),
  strengths: z.array(z.string().max(1000)).max(20),
  gaps: z.array(z.string().max(1000)).max(20),
  improvements: z.array(z.string().max(1000)).max(20),
  tailoredSummary: z.string().max(3000),
});

const FIELD_PROMPT: Record<string, string> = {
  skills:
    "Select relevant skills only when supported by candidate context. Do not invent skills. If none are supported, return an empty list.",
  coursework:
    "Select coursework only when explicitly supported by candidate context. Do not invent courses. If none are supported, return an empty list.",
  summary:
    "Write 3 alternative 2-sentence professional CV summaries for this candidate. Use only facts explicitly supported by candidate context. Do not invent employers, titles, skills, achievements, awards, credentials, or metrics. Use [clarify] where essential information is missing.",
  experience_bullets:
    "Rewrite supplied experience as concise impact-oriented bullets. Never add outcomes, responsibilities, tools, or metrics absent from the source. Use [add verified result] where a result is needed but missing.",
  project_description:
    "Rewrite supplied project details concisely. Never invent features, outcomes, tools, or metrics; use [add verified result] when needed.",
  awards:
    "Return only awards or achievements explicitly present in candidate context. Do not invent awards. If none are documented, return an empty list.",
  certifications:
    "Return only certifications explicitly present in candidate context. Do not invent credentials. If none are documented, return an empty list.",
  metrics:
    "Rewrite supplied bullets without inventing metrics. Keep supplied numbers unchanged; where a metric would help but is absent, use [add verified metric].",
};

export const suggestCvField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => schema.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await consumeAiUsage(context.userId, "cv_suggest")))
      return { suggestions: [] as string[], error: "AI usage limit reached. Try again later." };
    const system = `You are a resume coach. Use only facts explicitly supported by the supplied candidate context. Never invent skills, employers, titles, awards, certifications, accomplishments, dates, or metrics. If information is missing, use a clear placeholder or return no suggestion. Reply ONLY with a JSON object: {"suggestions": string[]}. No prose, no markdown fences.`;
    const user = `${FIELD_PROMPT[data.field]}\n\nCandidate context (JSON):\n${JSON.stringify(data.context ?? {}, null, 2)}`;

    let providerResult: Awaited<ReturnType<typeof callAiProvider>>;
    try {
      providerResult = await callAiProvider(
        [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        { operation: "cv.suggest", json: true, maxTokens: 2048, userId: context.userId },
      );
    } catch {
      return { suggestions: [] as string[], error: "AI unavailable." };
    }
    const { response: res, model, provider } = providerResult;
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      logEvent("ai", "error", {
        op: "cv.suggest",
        provider,
        model,
        field: data.field,
        status: res.status,
        body: t.slice(0, 300),
      });
      return {
        suggestions: [] as string[],
        error: res.status === 429 ? "Rate limited. Try again shortly." : "AI unavailable.",
      };
    }
    const json = await res.json();
    const raw: string = json?.choices?.[0]?.message?.content ?? "{}";
    try {
      const parsed = SuggestionsResponseSchema.parse(
        JSON.parse(raw.replace(/^```json\s*|```$/g, "").trim()),
      );
      return { suggestions: parsed.suggestions, error: null };
    } catch {
      return { suggestions: [], error: "Could not parse suggestions." };
    }
  });

const analyzeSchema = z.object({
  cvText: z.string().min(20).max(30000),
  jobTitle: z.string().min(1).max(200),
  jobCompany: z.string().max(200).optional().nullable(),
  jobDescription: z.string().max(30000).optional().nullable(),
  aiConsent: z.literal(true),
});

export const analyzeCvForJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => analyzeSchema.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await consumeAiUsage(context.userId, "cv_analyze")))
      return { ok: false as const, error: "CV analysis limit reached. Try again later." };
    const system = `You are an ATS resume screener for big-tech and BD IT roles. Use only facts explicitly present in the CV. Never invent achievements, skills, credentials, employers, dates, awards, or metrics. Suggestions must be clearly marked as suggestions and must not state unverified facts as true. Reply ONLY with JSON matching this exact shape (no prose, no code fences):
{
  "matchScore": number,           // 0-100 overall fit
  "atsScore": number,             // 0-100 ATS parse quality
  "verdict": string,              // 1 short sentence overall verdict
  "matchedKeywords": string[],    // job keywords found in CV
  "missingKeywords": string[],    // job keywords missing from CV
  "strengths": string[],          // 3-5 bullets
  "gaps": string[],               // 3-5 bullets of what's missing / weak
  "improvements": string[],       // 5 concrete rewrite/add suggestions
  "tailoredSummary": string       // 2-sentence CV summary tailored to this job
}`;
    const user = `TARGET JOB
Title: ${data.jobTitle}
Company: ${data.jobCompany ?? "N/A"}
Description:
${(data.jobDescription ?? "").slice(0, 12000) || "(not provided)"}

CANDIDATE CV
${data.cvText.slice(0, 15000)}`;

    let providerResult: Awaited<ReturnType<typeof callAiProvider>>;
    try {
      providerResult = await callAiProvider(
        [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        { operation: "cv.analyze", json: true, maxTokens: 4096, userId: context.userId },
      );
    } catch {
      return { ok: false as const, error: "AI unavailable." };
    }
    const { response: res, model, provider } = providerResult;
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      logEvent("ai", "error", {
        op: "cv.analyze",
        provider,
        model,
        status: res.status,
        body: t.slice(0, 300),
      });
      return {
        ok: false as const,
        error:
          res.status === 429
            ? "Rate limited. Try again shortly."
            : res.status === 402
              ? "AI credits exhausted."
              : "AI unavailable.",
      };
    }
    const json = await res.json();
    const raw: string = json?.choices?.[0]?.message?.content ?? "{}";
    try {
      const validated = AnalysisResponseSchema.parse(
        JSON.parse(raw.replace(/^```json\s*|```$/g, "").trim()),
      );
      return {
        ok: true as const,
        analysis: validated,
      };
    } catch {
      return { ok: false as const, error: "Could not parse AI response." };
    }
  });
