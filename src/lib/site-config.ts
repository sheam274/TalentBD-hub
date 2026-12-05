const configuredUrl = import.meta.env.VITE_SITE_URL?.trim();

export const SITE_URL = (configuredUrl || "https://talentbd-hub.vercel.app").replace(/\/+$/, "");

export function serializeJsonLd(value: unknown): string {
  return (JSON.stringify(value) ?? "null")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}
