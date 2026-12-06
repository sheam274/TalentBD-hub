import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCompanyBySlug } from "@/lib/jobs.functions";
import { SITE_URL } from "@/lib/site-config";
import { ScrollReveal } from "@/components/ScrollReveal";
import { CompanyLogo } from "@/components/CompanyLogo";
import { Globe, MapPin, Briefcase, Building2, ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/companies/$slug")({
  loader: ({ params }) => getCompanyBySlug({ data: { slug: params.slug } }),
  head: ({ params, loaderData }) => ({
    meta: [
      { title: `${loaderData?.company.name ?? params.slug} — Company · TalentBD` },
      { name: "description", content: loaderData?.company.description?.replace(/\s+/g, " ").slice(0, 160) || `Open roles, profile and details for ${loaderData?.company.name ?? params.slug} on TalentBD.` },
      { property: "og:title", content: `${loaderData?.company.name ?? params.slug} on TalentBD` },
      { property: "og:url", content: `${SITE_URL}/companies/${params.slug}` },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/companies/${params.slug}` }],
  }),
  component: CompanyDetail,
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-3xl p-10 text-sm text-destructive">{error.message}</div>
  ),
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl p-10">
      <h1 className="text-2xl font-bold">Company not found</h1>
      <p className="mt-2 text-sm">The company you’re looking for doesn’t exist. <Link to="/companies" className="underline">Back to companies</Link></p>
    </div>
  ),
});

function CompanyDetail() {
  const { slug } = Route.useParams();
  const initialCompany = Route.useLoaderData();
  const fn = useServerFn(getCompanyBySlug);
  const q = useQuery({ queryKey: ["company", slug], queryFn: () => fn({ data: { slug } }), initialData: initialCompany, staleTime: 60_000 });

  if (q.isLoading) return (
    <div className="mx-auto max-w-5xl p-10">
      <h1 className="sr-only">Loading company profile</h1>
      <span className="text-sm text-muted-foreground">Loading…</span>
    </div>
  );
  if (!q.data) throw notFound();
  const { company, jobs } = q.data;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10 md:px-6 page-enter">
      <Link to="/companies" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All companies
      </Link>

      <ScrollReveal>
        <header className="mt-4 glass rounded-2xl p-5 sm:p-6 md:p-8 flex flex-col md:flex-row gap-5 md:gap-6">
          <CompanyLogo name={company.name} url={company.logo_url} website={company.website} size={96} className="!rounded-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold break-words">{company.name}</h1>
              {"verification_status" in company && company.verification_status === "verified" && (
                <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                  Verified employer
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {company.industry && <span className="inline-flex items-center gap-1"><Building2 className="size-4" />{company.industry}</span>}
              {company.location && <span className="inline-flex items-center gap-1"><MapPin className="size-4" />{company.location}</span>}
              {company.website && (
                <a href={company.website} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 hover:underline break-all" style={{ color: "var(--color-primary)" }}>
                  <Globe className="size-4" />{company.website.replace(/^https?:\/\//, "")}
                </a>
              )}
            </div>
            {company.description && <p className="mt-4 text-sm leading-relaxed">{company.description}</p>}
          </div>
        </header>
      </ScrollReveal>

      <section className="mt-8 sm:mt-10">
        <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
          <Briefcase className="size-5" style={{ color: "var(--color-primary)" }} /> Open roles at {company.name}
        </h2>
        {jobs.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">No live openings right now — check back soon.</p>
        )}
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {jobs.map((j: any) => {
            const inner = (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold hover:underline">{j.job_title}</h3>
                  {j.is_featured && <span className="badge-featured">Hot</span>}
                  {j.source && <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{j.source}</span>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {[j.location, j.job_type, j.experience_level].filter(Boolean).join(" · ")}
                  {j.is_remote && " · Remote"}
                </p>
                {j.salary_range && (
                  <p className="mt-2 text-sm font-medium" style={{ color: "var(--color-primary)" }}>{j.salary_range}</p>
                )}
              </>
            );
            if (j.external_url) {
              return (
                <a key={j.id} href={j.external_url} target="_blank" rel="noreferrer" className="lift glass rounded-xl p-5 block">
                  {inner}
                </a>
              );
            }
            return (
              <Link key={j.id} to="/jobs/$jobId" params={{ jobId: j.id }} className="lift glass rounded-xl p-5 block">
                {inner}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
