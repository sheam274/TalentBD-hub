import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { checkEmailExists } from "@/lib/auth-check.functions";
import { z } from "zod";
import { consumeAuthReturnTo, defaultAuthenticatedRoute, rememberAuthReturnTo, safeAuthReturnTo } from "@/lib/auth-navigation";

const authSearchSchema = z.object({ redirectTo: z.string().optional() });

export const Route = createFileRoute("/auth")({
  validateSearch: (search) => authSearchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Sign in — Learn & Earn" },
      { name: "description", content: "Sign in or create your Learn & Earn account." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const { redirectTo: requestedDestination } = Route.useSearch();
  const destination = safeAuthReturnTo(requestedDestination);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [accountType, setAccountType] = useState<"student" | "employer">("student");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!loading && user && !busy) {
      nav({ to: (destination ?? consumeAuthReturnTo() ?? defaultAuthenticatedRoute(user)) as never, replace: true });
    }
  }, [user, loading, busy, nav, destination]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  // Surface OAuth callback errors that Supabase returns via URL params/hash.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const err = q.get("error") ?? h.get("error");
    if (!err) return;
    const desc = q.get("error_description") ?? h.get("error_description") ?? "";
    toast.error(desc || err);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setEmailError(null);
    setPasswordError(null);
    setFormError(null);
    try {
      if (mode === "signup") {
        if (otpSent) {
          const { error } = await supabase.auth.verifyOtp({ email, token: otp, type: "signup" });
          if (error) throw error;
          toast.success("Email verified. Welcome!");
          if (user) nav({ to: (destination ?? consumeAuthReturnTo() ?? defaultAuthenticatedRoute(user)) as never, replace: true });
          return;
        }
        rememberAuthReturnTo(destination);
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth${destination ? `?redirectTo=${encodeURIComponent(destination)}` : ""}`,
            data: {
              name,
              account_type: accountType,
              ...(accountType === "employer"
                ? { company_name: companyName, company_website: companyWebsite }
                : {}),
            },
          },
        });
        if (error) throw error;
        toast.success("We sent a 6-digit code to your email.");
        nav({ to: "/auth/otp", search: { email, ...(destination ? { redirectTo: destination } : {}) } });
        return;
      } else {
        rememberAuthReturnTo(destination);
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Welcome back");
        if (user) nav({ to: (destination ?? consumeAuthReturnTo() ?? defaultAuthenticatedRoute(user)) as never, replace: true });
      }
    } catch (err: any) {
      if (mode === "signin") rememberAuthReturnTo(null);
      const msg: string = err?.message ?? "Sign-in failed";
      const lower = msg.toLowerCase();
      if (mode === "signup" && otpSent) {
        setOtp("");
        setOtpError(lower.includes("expired") ? "Code expired. Request a new one." : "Invalid code");
      } else if (mode === "signin" && (lower.includes("invalid login") || lower.includes("invalid credentials"))) {
        // Determine which field is wrong by checking if the email is registered.
        try {
          const { exists } = await checkEmailExists({ data: { email } });
          if (exists) {
            setPassword("");
            setPasswordError("Incorrect password");
          } else {
            setEmail("");
            setEmailError("No account with this email");
          }
        } catch {
          setPassword("");
          setPasswordError("Incorrect password");
        }
      } else if (lower.includes("email not confirmed")) {
        setEmailError("Please confirm your email before signing in");
      } else if (lower.includes("user already registered") || lower.includes("already registered")) {
        setEmailError("An account with this email already exists");
      } else if (lower.includes("password")) {
        setPasswordError(msg);
      } else if (lower.includes("email")) {
        setEmailError(msg);
      } else {
        setFormError(msg);
        toast.error(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function resendOtp() {
    if (cooldown > 0) return;
    setBusy(true);
    setOtpError(null);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email });
      if (error) throw error;
      setCooldown(60);
      toast.success("New code sent");
    } catch (err: any) {
      toast.error(err?.message ?? "Could not resend code");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    const origin = window.location.origin;
    const isLovableHost = /\.lovable\.(app|dev)$|\.lovableproject\.com$/.test(window.location.hostname);
    // Avoid logging OAuth callback URLs, provider responses, or token-bearing data.
    try {
      rememberAuthReturnTo(destination);
      const callback = new URL("/auth", origin);
      if (destination) callback.searchParams.set("redirectTo", destination);
      const redirectTo = callback.toString();
      if (isLovableHost) {
        const res = await lovable.auth.signInWithOAuth("google", { redirect_uri: redirectTo });
        if (res.error) {
          rememberAuthReturnTo(null);
          toast.error(res.error.message ?? "Google sign-in failed");
        }
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: false },
      });
      if (error) {
        rememberAuthReturnTo(null);
        toast.error(error.message ?? "Google sign-in failed");
      }
    } catch (err: any) {
      rememberAuthReturnTo(null);
      toast.error(err?.message ?? "Google sign-in failed");
    }
  }

  return (
    <div className="auth-shell page-enter">
      <div className="auth-card">
        <p className="auth-eyebrow">TalentBD account</p>
        <h1 className="mt-2 text-3xl font-bold">{mode === "signin" ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "signup"
            ? "Sign up as a job seeker or as a company hiring talent."
            : "Access your learning, CV, and job applications."}
        </p>

        {mode === "signup" && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {(["student", "employer"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAccountType(t)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${accountType === t ? "border-primary bg-primary text-primary-foreground shadow-sm" : "bg-white hover:bg-muted"}`}
              >
                {t === "student" ? "Job seeker" : "Employer / Company"}
              </button>
            ))}
          </div>
        )}

        <button onClick={google} className="mt-5 w-full rounded-xl border px-4 py-2.5 text-sm font-semibold hover:bg-muted">
          Continue with Google
        </button>
        <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
          <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "signup" && !otpSent && (
            <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Full name" className="w-full rounded-md border px-3 py-2 text-sm" />
          )}
          {mode === "signup" && !otpSent && accountType === "employer" && (
            <>
              <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} required placeholder="Company name" className="w-full rounded-md border px-3 py-2 text-sm" />
              <input value={companyWebsite} onChange={(e) => setCompanyWebsite(e.target.value)} type="url" placeholder="Company website (optional)" className="w-full rounded-md border px-3 py-2 text-sm" />
            </>
          )}
          <div>
            <input
              value={email}
              onChange={(e) => { setEmail(e.target.value); setEmailError(null); setFormError(null); }}
              required
              type="email"
              placeholder={emailError ?? "Email"}
              aria-invalid={!!emailError}
              readOnly={mode === "signup" && otpSent}
              className={`w-full rounded-md border px-3 py-2 text-sm ${emailError ? "border-red-500 placeholder:text-red-500" : ""}`}
            />
          </div>
          {!(mode === "signup" && otpSent) && (
          <div>
            <input
              value={password}
              onChange={(e) => { setPassword(e.target.value); setPasswordError(null); setFormError(null); }}
              required
              type="password"
              minLength={6}
              placeholder={passwordError ?? "Password"}
              aria-invalid={!!passwordError}
              className={`w-full rounded-md border px-3 py-2 text-sm ${passwordError ? "border-red-500 placeholder:text-red-500" : ""}`}
            />
          </div>
          )}
          {mode === "signup" && otpSent && (
            <div>
              <input
                value={otp}
                onChange={(e) => { setOtp(e.target.value.replace(/\D/g, "").slice(0, 6)); setOtpError(null); }}
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder={otpError ?? "Enter 6-digit code from email"}
                aria-invalid={!!otpError}
                className={`w-full rounded-md border px-3 py-2 text-sm tracking-widest ${otpError ? "border-red-500 placeholder:text-red-500" : ""}`}
              />
              <div className="mt-2 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={resendOtp}
                  disabled={busy || cooldown > 0}
                  className="underline text-muted-foreground disabled:no-underline disabled:opacity-60"
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
                </button>
                <button type="button" onClick={() => { setOtpSent(false); setOtp(""); setOtpError(null); }} className="underline text-muted-foreground">Use a different email</button>
              </div>
            </div>
          )}
          <button type="submit" disabled={busy} className="w-full rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60" style={{ background: "var(--color-primary)", color: "var(--color-primary-foreground)" }}>
            {busy ? "…" : mode === "signin" ? "Sign in" : otpSent ? "Verify code" : "Create account"}
          </button>
          {formError && (
            <p role="alert" className="text-center text-sm text-red-600 font-medium">{formError}</p>
          )}
        </form>

        <button onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="mt-4 w-full text-sm" style={{ color: "var(--color-primary)" }}>
          {mode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}
