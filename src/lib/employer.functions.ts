import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function myCompany(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("company_members")
    .select("company_id, company:companies(*)")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("No company linked to this account");
  return { companyId: data.company_id as string, company: data.company };
}

export const getMyCompany = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("company_members")
      .select("company_id, role, company:companies(*)")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: verificationRequest, error: requestError } = await supabaseAdmin
      .from("company_verification_requests")
      .select("business_email, submitted_at, reviewed_at, review_note")
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (requestError) throw new Error(requestError.message);
    return { ...data, verificationRequest };
  });

export const updateMyCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      name: z.string().min(1).max(120),
      website: z.string().url().or(z.literal("")).optional().nullable(),
      businessEmail: z.string().email().max(254),
      logo_url: z.string().url().or(z.literal("")).optional().nullable(),
      industry: z.string().max(120).optional().nullable(),
      location: z.string().max(160).optional().nullable(),
      description: z.string().max(4000).optional().nullable(),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: verificationSubmitted, error } = await context.supabase.rpc("update_employer_company", {
      p_name: data.name,
      p_website: data.website || "",
      p_business_email: data.businessEmail,
      p_logo_url: data.logo_url || null,
      p_industry: data.industry || null,
      p_location: data.location || null,
      p_description: data.description || null,
    });
    if (error) throw new Error(error.message);
    return { ok: true, verificationSubmitted };
  });

/* Employer-wide interview invitations across their company's applications */
export const employerListInterviews = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { companyId } = await myCompany(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("interview_invitations")
      .select("*, application:job_applications!inner(id, user_id, job:job_marketplace!inner(id, job_title, company_id), applicant:profiles(name))")
      .eq("application.job.company_id", companyId)
      .order("scheduled_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/* Employer-wide appointment letters across their company's applications */
export const employerListLetters = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { companyId } = await myCompany(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("appointment_letters")
      .select("*, application:job_applications!inner(id, user_id, job:job_marketplace!inner(id, job_title, company_id), applicant:profiles(name))")
      .eq("application.job.company_id", companyId)
      .order("issued_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createCompanyForMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      name: z.string().min(1).max(120),
      website: z.string().url().max(500),
      businessEmail: z.string().email().max(254),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: companyId, error } = await context.supabase.rpc("create_employer_company", {
      p_name: data.name,
      p_website: data.website,
      p_business_email: data.businessEmail,
    });
    if (error) throw new Error(error.message);
    if (!companyId) throw new Error("Company creation failed.");
    return { ok: true, companyId };
  });

export const employerListJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { companyId } = await myCompany(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("job_marketplace")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const jobInput = z.object({
  id: z.string().uuid().optional(),
  job_title: z.string().min(1).max(160),
  description: z.string().max(8000).optional().nullable(),
  is_remote: z.boolean(),
  salary_range: z.string().max(80).optional().nullable(),
  requirements: z.array(z.string().max(200)).max(20),
  discipline: z.string().max(80).optional().nullable(),
  is_live: z.boolean(),
  category: z.string().max(80).optional().nullable(),
  location: z.string().max(160).optional().nullable(),
  experience_level: z.string().max(80).optional().nullable(),
  job_type: z.string().max(80).optional().nullable(),
  application_deadline: z.string().optional().nullable(),
});

export const employerUpsertJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => jobInput.parse(i))
  .handler(async ({ data, context }) => {
    const { companyId, company } = await myCompany(context.supabase, context.userId);
    const verified = (company as { verification_status?: string } | null)?.verification_status === "verified";
    const { id, ...jobFields } = data;
    const payload = {
      ...jobFields,
      company_id: companyId,
      company: (company as any)?.name ?? "",
      is_live: verified && data.is_live,
    };
    const { error } = id
      ? await context.supabase.from("job_marketplace").update(payload).eq("id", id).eq("company_id", companyId)
      : await context.supabase.from("job_marketplace").insert(payload);
    if (error) throw new Error(error.message);
    return { ok: true, requiresVerification: !verified && data.is_live };
  });

export const employerDeleteJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => i)
  .handler(async ({ data, context }) => {
    const { companyId } = await myCompany(context.supabase, context.userId);
    const { error } = await context.supabase
      .from("job_marketplace")
      .delete()
      .eq("id", data.id)
      .eq("company_id", companyId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const employerListApplicants = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ jobId: z.string().uuid().optional() }).parse(i))
  .handler(async ({ data, context }) => {
    const { companyId } = await myCompany(context.supabase, context.userId);
    let q = context.supabase
      .from("job_applications")
      .select("id, status, stage, created_at, cover_note, user_id, job:job_marketplace!inner(id, job_title, company_id), applicant:profiles(id, name, discipline)")
      .eq("job.company_id", companyId)
      .order("created_at", { ascending: false });
    if (data.jobId) q = q.eq("job_id", data.jobId);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const employerGetApplication = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: app, error } = await context.supabase
      .from("job_applications")
      .select("*, job:job_marketplace(*), applicant:profiles(id, name, discipline, skills)")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return app;
  });

export const updateApplicationStage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      id: z.string().uuid(),
      stage: z.enum(["applied", "screening", "interview", "offer", "hired", "rejected", "withdrawn"]),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("job_applications")
      .update({ stage: data.stage, stage_updated_at: new Date().toISOString(), status: data.stage })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });