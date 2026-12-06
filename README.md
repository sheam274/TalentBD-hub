# ⚡ TalentBD Hub

> **Empowering Talent, Elevating Careers.**  
> A next-generation, AI-driven recruitment and career accelerator platform designed to bridge job seekers, employers, and administrators through automated job matching, real-time interview simulations, and computer science learning ecosystems.

---

## 📸 Overview & Key Features

TalentBD Hub transforms the modern hiring journey by combining full-stack architecture with intelligent career tools:

- 🎯 **Automated Job Matching & Tracking:** Real-time job search powered by dynamic match scoring algorithms to give candidate applications instant visibility.
- 🤖 **AI Resume Builder & CV Parser:** Automated document parsing and optimized CV generation tailored for technical and corporate standards.
- 🎙️ **Interactive Mock Interviews:** Simulated interview modules equipped with response evaluation, session history tracking, and actionable feedback.
- 💼 **Enterprise Employer Suite:** Complete recruiter workspace to post jobs, manage candidate pipelines, schedule interviews, and issue automated offer/rejection workflows.
- 🛡️ **Role-Based Admin Control & Audit:** Full system observability, audit logs, credential validation, Row Level Security (RLS), and database metrics.
- 📚 **CSE Learning & Assessment Engine:** Built-in interactive learning tracks and exam preparation modules tailored for Computer Science & Engineering students and software roles.

---

## 🛠️ Tech Stack & Architecture

| Layer                    | Technology                                                                                                                                            |
| :----------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend Framework**   | React 19 (TypeScript), Vite                                                                                                                           |
| **Full-Stack Framework** | TanStack Start (SSR/server functions)                                                                                                                 |
| **Routing & State**      | TanStack Start file-based routing (TanStack Router), TanStack Query                                                                                   |
| **Styling & Components** | Tailwind CSS 4, Radix UI primitives, Lucide Icons                                                                                                     |
| **Backend & Database**   | Supabase (PostgreSQL, Realtime, Auth, Storage)                                                                                                        |
| **Security**             | Row Level Security (RLS), JWT Authentication                                                                                                          |
| **Runtime & Tooling**    | Node.js 22.12+ (required by the installed TanStack Start server core); Bun may also run package scripts, but Node is the supported deployment runtime |

The Supabase database uses `20261204120000_ai_usage_limits.sql` for shared per-user AI limits, `20261205120000_audit_log_schema_sync.sql` for audit logging, and `20261205130000_runtime_schema_reconciliation.sql` for company synchronization, private authorization helpers, interview media storage, and quiz access rules. AI limits are chat 20/minute, CV suggestions 10/minute, CV analysis 3/hour, interview creation 3/hour, open-answer evaluation 15/hour, and interview finalization 3/hour. The limiter fails closed if its database RPC is unavailable.

The portfolio integrity migration adds server-recorded quiz attempts (three per user/module or exam in 24 hours), atomic interview completion, unique credential constraints, pending employer verification, sensitive audit-field redaction with 90-day pruning, and AI-provider usage telemetry. Audit pruning runs daily through Vercel Cron; set `CRON_SECRET` in the Vercel Production environment so scheduled requests are authenticated. AI requests use a 15-second timeout, one retry, and the other configured provider as fallback. Token usage is recorded when returned by the provider; cost is recorded when the provider reports it or when per-million-token rates are configured with the optional `AI_*_COST_PER_MILLION` variables in [.env.example](.env.example). Apply migrations before deploying code that calls their database functions.

## Deploy to Vercel

Use the repository root, `npm install`, `npm run build`, and the generated `.vercel/output` directory. The build runs TypeScript checking before compiling the app. Vercel’s Nitro adapter currently selects the Node.js 24 runtime; the package requires Node.js 22.12 or newer.

Set these Vercel environment variables for Production and Preview as needed:

- `VITE_SITE_URL` — the canonical public origin for this deployment (`https://talentbd-hub.vercel.app` in Production). This drives canonical links, the sitemap, and `robots.txt`.
- `SUPABASE_URL` and `VITE_SUPABASE_URL` — the same Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY` — the same publishable key.
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never use a `VITE_` prefix.
- At least one of `GOOGLE_GEMINI_API_KEY` or `LOVABLE_API_KEY` for AI functions.
- `JOBS_SYNC_SECRET` if the external jobs sync hook will be used.
- `CRON_SECRET` to authenticate the daily audit-log retention job.

`SUPABASE_PROJECT_ID` and `VITE_SUPABASE_PROJECT_ID` should match the same project ref. Keep database passwords out of Vercel runtime variables; they are only needed for local administrative migration commands. See [.env.example](.env.example) for the local variable names. Apply new SQL migrations to Supabase before deploying app code that depends on them.

`GOOGLE_GEMINI_API_KEY` authenticates against the Gemini Developer API (`generativelanguage.googleapis.com`), not Vertex AI. Google sign-in is handled by Supabase Auth; configure its Google provider and redirect URLs in Supabase rather than adding Google Cloud credentials to the app.

### Supabase authentication redirects

In Supabase **Authentication → URL Configuration**, set the Site URL to `https://talentbd-hub.vercel.app` and add the local and deployed callback origins to Redirect URLs. For the default local Vite port, add `http://localhost:8080/**` and, if used, `http://127.0.0.1:8080/**`. Add `https://talentbd-hub.vercel.app/**` and the Vercel preview pattern you use. The app sends OAuth and email confirmation callbacks to the current origin at `/auth`; Supabase falls back to the Site URL when that callback origin is not allow-listed. The browser auth client uses PKCE so OAuth callbacks use a one-time code rather than bearer tokens in the URL.

---

## 📁 Project Structure

```text
.
├── scripts/              # Database orchestration & seed scripts
│   ├── db-setup.sh       # Automated environment & DB bootstrapper
│   └── seed.sql          # Initial mock data and lookup tables
├── src/
│   ├── assets/           # Media assets, branding, and dynamic graphics
│   ├── components/       # UI primitives and composite features (Shadcn UI)
│   ├── hooks/            # Reusable React hooks for data fetching and state
│   ├── integrations/     # Supabase client configurations and external APIs
│   ├── lib/              # Core business logic, scoring algorithms, and utils
│   ├── routes/           # TanStack file-based routing directory
│   │   ├── _authenticated/# Protected routes (User, Admin, Employer portals)
│   │   └── api/          # Public API hooks and sync endpoints
│   ├── router.tsx        # Central router configuration
│   └── server.ts         # SSR / Edge runtime entrypoint
└── supabase/
    ├── config.toml       # Supabase CLI runtime configurations
    └── migrations/       # Production database versioning & SQL migrations
```
