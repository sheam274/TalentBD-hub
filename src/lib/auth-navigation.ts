import type { User } from "@supabase/supabase-js";

const RETURN_TO_KEY = "talentbd.auth.returnTo";

export function safeAuthReturnTo(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\") || Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  })) return null;
  return value;
}

export function rememberAuthReturnTo(value: unknown): void {
  if (typeof window === "undefined") return;
  const safe = safeAuthReturnTo(value);
  try {
    if (safe) window.sessionStorage.setItem(RETURN_TO_KEY, safe);
    else window.sessionStorage.removeItem(RETURN_TO_KEY);
  } catch { /* Storage may be unavailable in restricted browser contexts. */ }
}

export function consumeAuthReturnTo(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.sessionStorage.getItem(RETURN_TO_KEY);
    window.sessionStorage.removeItem(RETURN_TO_KEY);
    return safeAuthReturnTo(value);
  } catch { return null; }
}

export function defaultAuthenticatedRoute(user: User): "/employer/dashboard" | "/dashboard" {
  return user.user_metadata?.account_type === "employer" ? "/employer/dashboard" : "/dashboard";
}
