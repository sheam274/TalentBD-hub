import { lazy, Suspense, useState } from "react";
import { MessageCircle, X } from "lucide-react";

const ChatAssistant = lazy(() => import("@/components/ChatAssistant"));

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  return (
    <>
      {hasOpened && (
        <div className={open ? "" : "hidden"}>
        <Suspense
          fallback={
            <div
              role="status"
              className="fixed bottom-24 right-4 z-50 flex h-40 w-[calc(100vw-2rem)] max-w-sm items-center justify-center rounded-2xl border bg-white text-sm text-muted-foreground shadow-xl"
            >
              Loading AI assistant…
            </div>
          }
        >
          <ChatAssistant onClose={() => setOpen(false)} />
        </Suspense>
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          if (!open) setHasOpened(true);
          setOpen((value) => !value);
        }}
        aria-label={open ? "Close AI assistant" : "Open AI assistant"}
        aria-expanded={open}
      className="fixed bottom-5 right-5 z-50 flex size-14 items-center justify-center rounded-full text-white shadow-xl transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        style={{
          background: "linear-gradient(135deg, var(--color-primary), var(--color-accent))",
          boxShadow: "0 12px 32px -8px color-mix(in oklab, var(--color-primary) 60%, transparent)",
        }}
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
      </button>
    </>
  );
}
