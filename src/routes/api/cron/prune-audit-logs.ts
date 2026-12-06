import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { logEvent } from "@/lib/server-logger";

function isAuthorized(request: Request, secret: string): boolean {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return false;

  const expectedBuffer = Buffer.from(secret);
  const tokenBuffer = Buffer.from(token);
  return (
    expectedBuffer.length === tokenBuffer.length &&
    timingSafeEqual(expectedBuffer, tokenBuffer)
  );
}

export const Route = createFileRoute("/api/cron/prune-audit-logs")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret || !isAuthorized(request, secret)) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: deleted, error } = await supabaseAdmin.rpc("prune_audit_logs");
        if (error) {
          logEvent("maintenance", "error", {
            op: "prune_audit_logs",
            error: error.message,
          });
          return Response.json({ error: "audit retention job failed" }, { status: 500 });
        }

        return Response.json({ ok: true, deleted });
      },
    },
  },
});
