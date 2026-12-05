import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AuthProvider } from "@/lib/auth-context";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { ChatWidget } from "@/components/ChatWidget";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "sonner";
import { SITE_URL, serializeJsonLd } from "@/lib/site-config";
import { consumeAuthReturnTo, defaultAuthenticatedRoute } from "@/lib/auth-navigation";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">The page you're looking for doesn't exist.</p>
        <div className="mt-6">
          <Link to="/" className="inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium" style={{ background: "var(--color-primary)", color: "var(--color-primary-foreground)" }}>
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => { reportLovableError(error, { boundary: "tanstack_root_error_component" }); }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button onClick={() => { router.invalidate(); reset(); }} className="rounded-md px-4 py-2 text-sm font-medium" style={{ background: "var(--color-primary)", color: "var(--color-primary-foreground)" }}>
            Try again
          </button>
          <a href="/" className="rounded-md border px-4 py-2 text-sm font-medium">Go home</a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "TalentBD — Learn, earn credentials, land jobs in Bangladesh" },
      { name: "description", content: "TalentBD: Bangladesh's learn-and-earn platform with courses, certifications, CV builder, ATS parser, and a local + global jobs marketplace." },
      { property: "og:site_name", content: "TalentBD" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: SITE_URL },
      { property: "og:title", content: "TalentBD — Learn, earn credentials, land jobs in Bangladesh" },
      { name: "twitter:title", content: "TalentBD — Learn, earn credentials, land jobs in Bangladesh" },
      { property: "og:description", content: "TalentBD: Bangladesh's learn-and-earn platform with courses, certifications, CV builder, ATS parser, and a local + global jobs marketplace." },
      { name: "twitter:description", content: "TalentBD: Bangladesh's learn-and-earn platform with courses, certifications, CV builder, ATS parser, and a local + global jobs marketplace." },
      { name: "twitter:card", content: "summary" },
      { name: "theme-color", content: "#c81e1e" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/brand-mark.svg" },
      { rel: "apple-touch-icon", href: "/brand-mark.svg" },
      { rel: "canonical", href: SITE_URL },
    ],
    scripts: [{
      type: "application/ld+json",
      children: serializeJsonLd({
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "TalentBD",
        url: SITE_URL,
        logo: `${SITE_URL}/brand-mark.svg`,
        description: "Bangladesh's learn-and-earn platform for career skills, CV tools, and local and global jobs.",
      }),
    }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head><HeadContent /></head>
      <body>
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-primary focus:shadow-lg">
          Skip to content
        </a>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function AuthSync() {
  const router = useRouter();
  const qc = useQueryClient();
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_OUT") {
        qc.cancelQueries();
        qc.clear();
      } else {
        qc.invalidateQueries();
      }
      if (event === "SIGNED_IN" && session?.user) {
        queueMicrotask(() => {
          const destination = consumeAuthReturnTo() ?? defaultAuthenticatedRoute(session.user);
          void router.navigate({ to: destination as never, replace: true });
        });
      }
      router.invalidate();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, qc]);

  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthSync />
        <div className="flex min-h-screen flex-col">
          <SiteHeader />
          <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
            <Outlet />
          </main>
          <SiteFooter />
        </div>
        <Toaster richColors position="top-right" />
        <ChatWidget />
      </AuthProvider>
    </QueryClientProvider>
  );
}
