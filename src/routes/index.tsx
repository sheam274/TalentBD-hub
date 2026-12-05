import { createFileRoute } from "@tanstack/react-router";
import { ScrollReveal } from "@/components/ScrollReveal";
import { CtaButton } from "@/components/CtaButton";
import { SITE_URL } from "@/lib/site-config";
import { ArrowRight, Code2, Bolt, HardHat, Landmark, Palette, Megaphone, GraduationCap } from "lucide-react";
import pathaoAsset from "@/assets/partners/pathao.png.asset.json";
import brainstationAsset from "@/assets/partners/brainstation.png.asset.json";
import bkashAsset from "@/assets/partners/bkash.png.asset.json";
import grameenphoneAsset from "@/assets/partners/grameenphone.png.asset.json";

const PARTNER_LOGOS = [
  { name: "Pathao", url: pathaoAsset.url },
  { name: "Brain Station 23", url: brainstationAsset.url },
  { name: "bKash", url: bkashAsset.url },
  { name: "Grameenphone", url: grameenphoneAsset.url },
];

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TalentBD — Learn skills, earn credentials, land jobs in Bangladesh" },
      { name: "description", content: "TalentBD is Bangladesh's learn-and-earn platform: courses, certifications, CV builder, ATS parser, and a local + global jobs marketplace." },
      { property: "og:title", content: "TalentBD" },
      { property: "og:description", content: "Build skills. Earn credentials. Land the job." },
      { property: "og:url", content: SITE_URL },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: SITE_URL }],
  }),
  component: Landing,
});

const DISCIPLINES = [
  { name: "Computer Science", desc: "Web, mobile, data, networking and modern software engineering tracks.", icon: Code2, href: "/learn#cse" },
  { name: "Electrical & Electronic", desc: "Power systems, VLSI, embedded design and industrial automation.", icon: Bolt, href: "/learn#eee" },
  { name: "Civil Engineering", desc: "Structural, BIM/CAD and project management for the built world.", icon: HardHat, href: "/learn#civil" },
  { name: "Banking & Finance", desc: "Land roles across local banks, fintech and global remote finance.", icon: Landmark, href: "/jobs?category=Banking%2FFinance" },
  { name: "Design & Creative", desc: "Product design, UI, motion and brand for digital products.", icon: Palette, href: "/jobs?category=Design" },
  { name: "Sales & Marketing", desc: "Growth, brand and revenue roles across SaaS and consumer.", icon: Megaphone, href: "/jobs?category=Marketing" },
];

const STATS = [
  ["12k+", "Active Jobs"],
  ["450+", "Top Companies"],
  ["1.2k", "Expert Courses"],
  ["98%", "Hire Rate"],
];

const FEATURED_JOBS = [
  { initial: "P", color: "var(--eduma-ink)",   title: "Senior Frontend Engineer", meta: "Pathao • Dhaka, BD", tag: "Full-Time" },
  { initial: "B", color: "var(--eduma-red)",   title: "Backend Developer",        meta: "Brain Station 23 • Remote", tag: "Full-Time" },
  { initial: "G", color: "var(--eduma-navy)",  title: "Product Designer",         meta: "Grameenphone • Hybrid", tag: "Contract" },
];

const LEARNING_MODULES = [
  { title: "Full-Stack Web Development", desc: "Master React, Node and modern deployment workflows.", bg: "var(--eduma-ink)", href: "/learn#cse" },
  { title: "Power Systems Essentials",   desc: "From transmission to smart grids, taught by industry leads.", bg: "var(--eduma-red)", href: "/learn#eee" },
];

function Landing() {
  return (
    <div className="page-enter bg-background">
      {/* Hero — Ink Ambient Glow (premium dark) */}
      <section
        className="relative flex min-h-[calc(100svh-var(--header-h,4rem))] w-full flex-col overflow-hidden px-5 pt-10 pb-6 sm:px-6 sm:pt-14 sm:pb-8 md:pt-16 md:pb-8 lg:pt-20 lg:pb-10"
        style={{
          background:
            "radial-gradient(1200px 600px at 12% 0%, rgba(255,182,6,0.22), transparent 60%)," +
            "radial-gradient(1000px 700px at 90% 20%, rgba(254,82,82,0.20), transparent 60%)," +
            "radial-gradient(900px 800px at 50% 110%, rgba(17,17,39,0.10), transparent 65%)," +
            "linear-gradient(160deg, #fff7ee 0%, #ffe9d6 45%, #ffd3c4 100%)",
        }}
      >
        {/* Dotted grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(rgba(17,17,39,0.18) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
            maskImage: "radial-gradient(ellipse at center, #000 40%, transparent 85%)",
            WebkitMaskImage: "radial-gradient(ellipse at center, #000 40%, transparent 85%)",
          }}
        />
        {/* Ambient orbs */}
        <div
          className="pointer-events-none absolute -left-24 top-10 size-[520px] rounded-full blur-[130px]"
          style={{ background: "var(--eduma-red)", opacity: 0.22 }}
        />
        <div
          className="pointer-events-none absolute -right-24 bottom-0 size-[460px] rounded-full blur-[140px]"
          style={{ background: "var(--eduma-gold)", opacity: 0.28 }}
        />

        <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center">
          <div className="grid grid-cols-1 items-stretch gap-3 sm:gap-4 lg:grid-cols-2 lg:gap-8">
            {/* Left card — text + CTAs */}
            <div className="flex flex-col justify-center rounded-3xl px-2 pt-0 pb-2 sm:px-4 sm:pt-1 sm:pb-3 md:px-6 md:pt-3 md:pb-5 lg:pr-8 text-center lg:text-left">
              <div className="mb-2 sm:mb-3 inline-flex items-center gap-2 self-center rounded-full border border-[var(--eduma-ink)]/10 bg-white/70 px-3 py-1.5 sm:px-4 sm:py-2 shadow-sm backdrop-blur lg:self-start">
                <span className="relative flex size-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-green-500 ring-2 ring-green-400/40" />
                </span>
                <span className="text-xs font-semibold uppercase tracking-widest text-[var(--eduma-ink)]">
                  The Premium Talent Network
                </span>
              </div>

              <h1 className="mb-2 sm:mb-3 text-[1.75rem] font-extrabold leading-[1.1] tracking-tight text-[var(--eduma-ink)] sm:text-[2.25rem] sm:leading-[1.05] md:text-[2.75rem] md:leading-[1.05] lg:text-[4.25rem] lg:leading-[1.02]">
                Build skills.
                <br />
                Earn credentials.
                <br />
                <span
                  className="bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(254,82,82,0.25)]"
                  style={{
                    backgroundImage:
                      "linear-gradient(100deg, var(--eduma-red-strong) 0%, #b8350f 55%, #8a5a00 100%)",
                  }}
                >
                  Land the job.
                </span>
              </h1>

              <p className="mb-4 sm:mb-5 max-w-xl text-[0.95rem] leading-[1.55] text-[var(--eduma-ink)]/85 sm:text-base md:text-[1.0625rem] md:leading-[1.65] mx-auto lg:mx-0">
                TalentBD is Bangladesh's premium learn-and-earn platform — courses, verified
                certifications, a dual-style CV builder, an ATS parser, and a local + global jobs
                marketplace.
              </p>

              <nav
                aria-label="Primary hero actions"
                className="flex w-full flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:gap-4 justify-center lg:justify-start"
              >
                <CtaButton
                  to="/jobs"
                  variant="primary"
                  aria-label="Browse Live Jobs — view live engineering roles"
                >
                  <span>Browse Live Jobs</span>
                  <ArrowRight aria-hidden="true" focusable="false" className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none" />
                </CtaButton>
                <CtaButton
                  to="/learn"
                  variant="secondary"
                  aria-label="Start Learning Free — open engineering modules"
                >
                  <span>Start Learning Free</span>
                  <GraduationCap aria-hidden="true" focusable="false" className="h-4 w-4 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none" />
                </CtaButton>
              </nav>
            </div>

            {/* Lightweight career preview; no large autoplay video or external media request. */}
            <div className="relative mx-auto flex min-h-64 w-full max-w-[560px] items-center justify-center overflow-hidden rounded-[2rem] border border-white/70 bg-gradient-to-br from-[#fff7ee] via-[#ffe4d2] to-[#ffd2c4] p-5 shadow-xl sm:min-h-80 sm:p-8 lg:min-h-[440px]">
              <div aria-hidden="true" className="absolute inset-0 opacity-40" style={{ backgroundImage: "radial-gradient(rgba(17,17,39,.2) 1px, transparent 1px)", backgroundSize: "24px 24px" }} />
              <div className="relative w-full max-w-sm rounded-3xl border border-white/80 bg-white/90 p-5 shadow-2xl sm:p-7">
                <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">Your next step</p>
                    <h2 className="mt-1 text-xl font-bold sm:text-2xl">A career that moves forward</h2>
                  </div>
                  <div className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><GraduationCap className="size-6" /></div>
                </div>
                <div className="mt-5 space-y-3">
                  {["Build job-ready skills", "Create a standout CV", "Find roles that fit"].map((step, index) => (
                    <div key={step} className="flex items-center gap-3 rounded-xl bg-[#fff8f4] p-3">
                      <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{index + 1}</span>
                      <span className="text-sm font-semibold text-[var(--eduma-ink)]">{step}</span>
                      <ArrowRight className="ml-auto size-4 text-primary" />
                    </div>
                  ))}
                </div>
                <div className="mt-5 flex items-center gap-2 text-xs font-semibold text-muted-foreground"><span className="size-2 rounded-full bg-green-500" /> Personalized for Bangladesh and global opportunities</div>
              </div>
            </div>
          </div>

          {/* Trust */}
          <div className="mt-auto pt-4 sm:pt-5 md:pt-6 w-full max-w-5xl mx-auto border-t border-[var(--eduma-ink)]/10 px-2 sm:px-4 md:px-6 text-center">
            <p className="mb-2 sm:mb-3 md:mb-3 text-xs font-semibold uppercase tracking-widest leading-none text-[var(--eduma-ink)]">
              Trusted by innovators worldwide
            </p>
            <div className="mx-auto grid max-w-xl grid-cols-2 items-center gap-x-2 gap-y-2 leading-none sm:grid-cols-4 sm:gap-x-3 md:gap-x-4">
              {PARTNER_LOGOS.map((logo) => (
                <img
                  key={logo.name}
                  src={logo.url}
                  alt={`${logo.name} — trusted TalentBD hiring partner`}
                  loading="lazy"
                  decoding="async"
                  fetchPriority="low"
                  sizes="(min-width: 1024px) 160px, (min-width: 768px) 140px, (min-width: 640px) 120px, 110px"
                  width={160}
                  height={64}
                  className="mx-auto block h-16 w-auto max-w-full self-center object-contain align-middle leading-none opacity-90 transition duration-300 hover:opacity-100 hover:scale-105"
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 pt-12 pb-6 md:px-6 md:pt-20 md:pb-10">

        {/* Stats band */}
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {STATS.map(([n, l], i) => (
            <ScrollReveal key={l} delay={i * 60}>
              <div className="rounded-3xl border border-border bg-white p-8 text-center shadow-sm transition-shadow hover:shadow-md">
                <div className="mb-1 text-4xl font-bold" style={{ color: "var(--eduma-ink)", fontFamily: "Space Grotesk, sans-serif" }}>
                  {n}
                </div>
                <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{l}</div>
              </div>
            </ScrollReveal>
          ))}
        </div>

        {/* Disciplines grid */}
        <section>
          <div className="mb-10 flex flex-col items-end justify-between gap-4 md:flex-row">
            <div>
              <h2 className="mb-2 text-3xl font-bold tracking-tight md:text-4xl" style={{ color: "var(--eduma-ink)" }}>
                Browse Disciplines
              </h2>
              <div className="h-1.5 w-12 rounded-full" style={{ background: "var(--eduma-red)" }} />
            </div>
            <a
              href="/jobs"
              className="border-b-2 pb-1 text-sm font-bold uppercase tracking-widest transition-all hover:border-[var(--eduma-red-strong)]"
              style={{ color: "var(--eduma-red-strong)", borderColor: "color-mix(in oklab, var(--eduma-red-strong) 30%, transparent)" }}
            >
              View All Categories
            </a>
          </div>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {DISCIPLINES.map((d, i) => {
              const Icon = d.icon;
              return (
                <ScrollReveal key={d.name} delay={(i % 3) * 80}>
                  <a
                    href={d.href}
                    className="group block h-full rounded-3xl border border-border bg-white p-10 shadow-sm transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl"
                  >
                    <div
                      className="mb-8 flex size-14 items-center justify-center rounded-2xl transition-colors group-hover:bg-[var(--eduma-ink)]"
                      style={{ background: "var(--eduma-red-soft)" }}
                    >
                      <Icon className="size-6 transition-colors group-hover:text-white" style={{ color: "var(--eduma-red-strong)" }} />
                    </div>
                    <h3 className="mb-3 text-2xl font-bold" style={{ color: "var(--eduma-ink)" }}>
                      {d.name}
                    </h3>
                    <p className="leading-relaxed text-muted-foreground">{d.desc}</p>
                  </a>
                </ScrollReveal>
              );
            })}
          </div>
        </section>

        {/* Dual: Jobs + Learning */}
        <div className="flex flex-col gap-12">
          {/* Jobs — single full-width card */}
          <div className="space-y-8">
            <h3 className="flex items-center gap-4 text-2xl font-bold md:text-3xl" style={{ color: "var(--eduma-ink)" }}>
              Premium Roles
              <span className="h-[2px] flex-1 bg-border" />
            </h3>
            <div className="rounded-3xl border border-border bg-white p-6 shadow-sm md:p-8">
              <div className="divide-y divide-border">
                {FEATURED_JOBS.map((j) => (
                  <a
                    key={j.title}
                    href="/jobs"
                    className="group flex cursor-pointer items-center py-5 first:pt-0 last:pb-0 transition-colors"
                  >
                    <div
                      className="flex size-12 flex-shrink-0 items-center justify-center rounded-xl font-bold text-white"
                      style={{ background: j.color }}
                    >
                      {j.initial}
                    </div>
                    <div className="ml-5 flex-1">
                      <h4 className="text-lg font-bold transition-colors group-hover:text-[var(--eduma-red-strong)]" style={{ color: "var(--eduma-ink)" }}>{j.title}</h4>
                      <p className="text-sm text-muted-foreground">{j.meta}</p>
                    </div>
                    <div
                      className="rounded-full px-4 py-1.5 text-xs font-bold transition-colors group-hover:bg-[var(--eduma-red-strong)] group-hover:text-white"
                      style={{ background: "var(--eduma-red-soft)", color: "var(--eduma-red-strong)" }}
                    >
                      {j.tag}
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Modules — split card: animation | content */}
          <div className="space-y-8">
            <h3 className="flex items-center gap-4 text-2xl font-bold md:text-3xl" style={{ color: "var(--eduma-ink)" }}>
              Learning Modules
              <span className="h-[2px] flex-1 bg-border" />
            </h3>
            <div className="grid grid-cols-1 overflow-hidden rounded-3xl border border-border bg-white shadow-sm md:grid-cols-2">
              {/* Left — module preview */}
              <div
                className="relative flex aspect-video w-full items-center justify-center overflow-hidden md:aspect-auto md:h-full md:min-h-[320px]"
                style={{ background: "radial-gradient(circle at 75% 15%, rgba(255,182,6,.35), transparent 30%), linear-gradient(135deg, var(--eduma-ink), var(--eduma-navy))" }}
              >
                <div aria-hidden="true" className="absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.25) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.25) 1px, transparent 1px)", backgroundSize: "32px 32px" }} />
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ background: "linear-gradient(to top, rgba(11,16,32,0.85), transparent 75%)" }}
                />
                <div className="relative z-10 flex flex-col items-center gap-4 p-5 text-center">
                  <div className="inline-flex size-20 items-center justify-center rounded-3xl bg-white/10 text-white ring-1 ring-white/20"><GraduationCap className="size-10" /></div>
                  <div>
                    <p className="text-xl font-bold text-white sm:text-2xl">Learn • Build • Earn</p>
                    <p className="mt-1 text-sm text-white/75">Practical paths from skills to opportunity</p>
                  </div>
                </div>
              </div>

              {/* Right — module list */}
              <div className="flex flex-col justify-center gap-4 p-6 md:p-8">
                {LEARNING_MODULES.map((m) => (
                  <a
                    key={m.title}
                    href={m.href}
                    className="group relative flex flex-1 cursor-pointer flex-col justify-center gap-2 overflow-hidden rounded-2xl p-6"
                    style={{ background: m.bg }}
                  >
                    <div
                      className="absolute inset-0 opacity-80"
                      style={{ background: "linear-gradient(to top, var(--eduma-ink), transparent)" }}
                    />
                    <h4 className="relative z-10 text-lg font-bold leading-tight text-white md:text-xl">{m.title}</h4>
                    <p className="relative z-10 text-sm leading-relaxed text-white/80">{m.desc}</p>
                    <div
                      className="absolute bottom-0 left-0 h-1 w-full origin-left scale-x-0 transition-transform duration-500 group-hover:scale-x-100"
                      style={{ background: "var(--eduma-red)" }}
                    />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Final CTA */}
        <ScrollReveal>
          <section
            className="relative overflow-hidden rounded-[2.5rem] border border-border bg-white p-10 text-center shadow-xl md:p-16"
          >
            <h2 className="mb-3 text-3xl font-bold md:text-4xl" style={{ color: "var(--eduma-ink)" }}>Ready to grow your career?</h2>
            <p className="mb-7 text-muted-foreground">Join thousands of Bangladeshi engineers learning, certifying and getting hired on TalentBD.</p>
            <a
              href="/auth"
              className="inline-flex items-center gap-2 rounded-xl px-8 py-4 text-sm font-bold uppercase tracking-widest text-white shadow-lg transition-all hover:bg-[var(--eduma-navy)]"
              style={{ background: "var(--eduma-red-strong)" }}
            >
              Create free account <ArrowRight className="size-4" />
            </a>
          </section>
        </ScrollReveal>
      </div>
    </div>
  );
}


