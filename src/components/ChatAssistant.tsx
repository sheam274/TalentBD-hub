import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { X, Send, Loader2, Paperclip, MapPin, FileText, RotateCcw } from "lucide-react";
import { talentChat } from "@/lib/chat.functions";
import { getMyCv } from "@/lib/cv.functions";
import {
  extractChatAttachment,
  MAX_CHAT_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_CHARS,
  type ChatAttachment,
} from "@/lib/chat-attachments";
import { BrandMark } from "@/components/Brand";
import { useAuth } from "@/lib/auth-context";
import { Link } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";

type Msg = {
  role: "user" | "assistant";
  content: string;
  model?: string;
  fellBack?: boolean;
  needsLocation?: boolean;
};
type Location = { latitude: number; longitude: number };

const SUGGESTIONS = [
  "Suggest a 4-week CSE learning plan",
  "What skills do EEE jobs in Dhaka need?",
  "Improve my CV summary for fresher",
  "Best remote jobs for civil engineers",
];

const MAX_MESSAGE_CHARS = 18_000;
const MAX_HISTORY_CHARS = 18_000;

function getBoundedHistory(messages: Msg[]) {
  const history = messages.filter((message) => message.role !== "assistant" || message.content !== "Hi! I'm your TalentBD career coach. Ask me about learning tracks, jobs, or your CV.").slice(-6);
  if (history[0]?.role === "assistant") history.shift();
  const bounded = history.map((message, index) => ({
    ...message,
    // Keep attachment text at the tail of the newest user message.
    content: message.content.slice(index === history.length - 1 ? -MAX_MESSAGE_CHARS : -1_000),
  }));
  let remaining = MAX_HISTORY_CHARS;
  for (let index = bounded.length - 1; index >= 0; index--) {
    const message = bounded[index];
    if (remaining <= 0) return bounded.slice(index + 1);
    if (message.content.length > remaining) message.content = message.content.slice(-remaining);
    remaining -= message.content.length;
    if (remaining <= 0) return bounded.slice(index);
  }
  return bounded;
}

function stripCvBinaryData(value: unknown, depth = 0, budget = { remaining: 12_000 }): unknown {
  if (depth > 6 || budget.remaining <= 0) return "[content omitted]";
  if (typeof value === "string") {
    if (/^data:(image|application)\//i.test(value)) return "[embedded file omitted]";
    const text = value.slice(0, Math.min(2_000, budget.remaining));
    budget.remaining -= text.length;
    return text;
  }
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => stripCvBinaryData(item, depth + 1, budget));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !/^(photo|image|avatar|signature|base64|blob)$/i.test(key))
        .slice(0, 100)
        .map(([key, item]) => [key, stripCvBinaryData(item, depth + 1, budget)]),
    );
  }
  return value;
}

export default function ChatAssistant({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Hi! I'm your TalentBD career coach. Ask me about learning tracks, jobs, or your CV.",
    },
  ]);
  const [input, setInput] = useState("");
  const { user, loading: isAuthLoading } = useAuth();
  const chatFn = useServerFn(talentChat);
  const getMyCvFn = useServerFn(getMyCv);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const conversationId = useRef(0);
  const [isLocating, setIsLocating] = useState(false);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [lastModel, setLastModel] = useState<string | null>(null);
  const [lastFellBack, setLastFellBack] = useState(false);
  const [geminiMode, setGeminiMode] = useState<boolean>(() => {
    try {
      if (typeof window === "undefined") return false;
      return window.localStorage?.getItem("talentbd.chatMode") === "gemini";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage?.setItem("talentbd.chatMode", geminiMode ? "gemini" : "coach");
    } catch {
      /* storage unavailable (Safari private mode, quota, disabled) — ignore */
    }
  }, [geminiMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "talentbd.chatMode" || e.storageArea !== window.localStorage) return;
      setGeminiMode(e.newValue === "gemini");
    };
    try {
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    } catch {
      return;
    }
  }, []);

  const send = useMutation({
    mutationFn: ({ messages: next, location }: { messages: Msg[]; location?: Location; conversation: number }) =>
      chatFn({ data: { messages: next, mode: geminiMode ? "gemini" : "coach", location } }),
    onSuccess: (res, request) => {
      if (request.conversation !== conversationId.current) return;
      const model = "model" in res ? res.model : undefined;
      const fellBack = "fellBack" in res && Boolean(res.fellBack);
      const needsLocation = "needsLocation" in res && res.needsLocation === true;
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.reply, model, fellBack, needsLocation },
      ]);
      if (model) setLastModel(model);
      setLastFellBack(fellBack);
    },
    onError: (_error, request) => {
      if (request.conversation !== conversationId.current) return;
      setMessages((prev) => [...prev, { role: "assistant", content: "I couldn't reach the AI service just now. Please try again." }]);
    },
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "auto", block: "nearest" });
  }, [messages]);

  async function attachSavedCv() {
    if (!user || isAuthLoading) return;
    if (attachments.length >= MAX_CHAT_ATTACHMENTS) {
      toast.error(`You can attach up to ${MAX_CHAT_ATTACHMENTS} documents.`);
      return;
    }
    setIsReadingFiles(true);
    try {
      const cv = await getMyCvFn();
      if (!cv?.builder_payload || typeof cv.builder_payload !== "object") {
        toast.error("No saved CV found. Create one in the CV Builder or attach a file.");
        return;
      }
      const remaining = MAX_TOTAL_ATTACHMENT_CHARS - attachments.reduce((sum, item) => sum + item.text.length, 0);
      if (remaining <= 0) {
        toast.error("The attachment text limit has been reached. Remove a document first.");
        return;
      }
      const fullText = JSON.stringify(stripCvBinaryData(cv.builder_payload), null, 2);
      if (attachments.some((attachment) => attachment.name === "My saved TalentBD CV")) {
        toast.info("Your saved CV is already attached.");
        return;
      }
      const text = fullText.slice(0, remaining);
      setAttachments((previous) => [
        ...previous,
        { name: "My saved TalentBD CV", size: new TextEncoder().encode(fullText).length, text, truncated: text.length < fullText.length },
      ]);
      toast.success("Saved CV attached. It will be sent only when you send your message.");
    } catch {
      toast.error("Couldn't load your saved CV. Please try again or attach a file.");
    } finally {
      setIsReadingFiles(false);
    }
  }

  function submit(text?: string) {
    if (!user || isAuthLoading) return;
    const content = (text ?? input).trim();
    if ((!content && attachments.length === 0) || send.isPending || isReadingFiles) return;
    const attachmentContent = attachments
      .map(
        (attachment) =>
          `[Uploaded document: ${attachment.name}]\n${attachment.text}${
            attachment.truncated ? "\n[Document text truncated to fit the chat limit.]" : ""
          }`,
      )
      .join("\n\n");
    const pageContext = typeof window !== "undefined"
      ? `[Current page: ${document.title}; ${window.location.pathname}]`
      : "";
    const finalContent = [content || "Please review the attached document(s).", pageContext, attachmentContent]
      .filter(Boolean)
      .join("\n\n");
    const next: Msg[] = [...messages, { role: "user", content: finalContent }];
    setMessages(next);
    setInput("");
    setAttachments([]);
    send.mutate({ messages: getBoundedHistory(next), conversation: conversationId.current });
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Location is unavailable in this browser. You can still type a city or region.",
          needsLocation: true,
        },
      ]);
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const next: Msg[] = [
          ...messages,
          { role: "user", content: "Use my current location for the weather." },
        ];
        setMessages(next);
        send.mutate({
          messages: getBoundedHistory(next),
          conversation: conversationId.current,
          location: { latitude: coords.latitude, longitude: coords.longitude },
        });
        setIsLocating(false);
      },
      (error) => {
        const detail =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied."
            : error.code === error.TIMEOUT
              ? "The location request timed out."
              : "Your location is unavailable.";
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `${detail} You can still type a city or region for the weather.`,
            needsLocation: true,
          },
        ]);
        setIsLocating(false);
      },
      { enableHighAccuracy: false, maximumAge: 300_000, timeout: 10_000 },
    );
  }

  return (
        <div
          role="dialog"
          aria-label="TalentBD AI assistant"
          className="fixed bottom-24 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border shadow-2xl"
          style={{ height: "min(560px, 75dvh)", background: "white" }}
        >
          <div
            className="flex items-center gap-2 px-4 py-3 text-white"
            style={{
              background: "linear-gradient(135deg, var(--color-primary), oklch(0.45 0.18 250))",
            }}
          >
            <BrandMark size={22} className="rounded-md bg-white/10 p-0.5" />
            <div className="flex-1">
              <div className="text-sm font-bold">TalentBD AI Coach</div>
              <div className="text-[11px] opacity-80">
                {lastModel ? (
                  <>
                    Powered by <span className="font-semibold">{lastModel}</span>
                    {lastFellBack && (
                      <span className="ml-1 rounded bg-warning px-1 text-[10px] font-semibold text-warning-foreground">
                        fallback
                      </span>
                    )}
                  </>
                ) : (
                  <>Powered by Google Gemini</>
                )}
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close AI assistant" className="rounded-md p-2 text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <X className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                conversationId.current += 1;
                send.reset();
                setMessages([{ role: "assistant", content: "Hi! I'm your TalentBD career coach. Ask me about learning tracks, jobs, or your CV." }]);
                setInput("");
                setAttachments([]);
                setLastModel(null);
                setLastFellBack(false);
              }}
              aria-label="Start a new chat and clear this conversation"
              title="Start a new chat"
              className="rounded-md p-2 text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <RotateCcw className="size-4" />
            </button>
            <div
              role="group"
              aria-label="Assistant mode"
              className="flex items-center gap-0.5 rounded-full bg-white/15 p-0.5 text-[10px] font-semibold backdrop-blur transition hover:bg-white/25"
            >
              <button
                type="button"
                onClick={() => setGeminiMode(false)}
                title="Career coach with TalentBD context"
                className={`rounded-full px-2 py-1 transition ${
                  !geminiMode ? "bg-white text-ink shadow" : "text-white/80 hover:text-white"
                }`}
              >
                Coach
              </button>
              <button
                type="button"
                onClick={() => setGeminiMode(true)}
                title="Pure Gemini mode (minimal system prompt)"
                className={`rounded-full px-2 py-1 transition ${
                  geminiMode ? "bg-white text-ink shadow" : "text-white/80 hover:text-white"
                }`}
              >
                Gemini
              </button>
            </div>
          </div>

          <div
            className="flex-1 space-y-3 overflow-y-auto p-3"
            aria-live="polite"
            style={{ background: "color-mix(in oklab, var(--color-primary) 4%, white)" }}
          >
            {!user && !isAuthLoading && (
              <div className="rounded-xl border border-primary/15 bg-white p-3 text-sm" role="status">
                Sign in to use private AI coaching and attach your CV. Your CV is only shared when you send a message.
                <Link to="/auth" className="ml-1 font-semibold text-primary underline">Sign in</Link>
              </div>
            )}
            {isAuthLoading && <p className="text-xs text-muted-foreground" role="status">Checking your sign-in…</p>}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div className="max-w-[85%]">
                  <div
                    className={`rounded-2xl px-3 py-2 text-sm ${
                      m.role === "user"
                        ? "whitespace-pre-wrap rounded-br-sm text-white"
                        : "rounded-bl-sm border bg-white"
                    }`}
                    style={m.role === "user" ? { background: "var(--color-primary)" } : {}}
                  >
                    {m.role === "user" ? (
                      m.content
                    ) : (
                      <div className="prose prose-sm max-w-none prose-pre:bg-ink prose-pre:text-white prose-code:before:hidden prose-code:after:hidden">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                  {m.role === "assistant" && m.needsLocation && (
                    <div className="mt-1">
                      <button
                        type="button"
                        onClick={useCurrentLocation}
                        disabled={isLocating || send.isPending}
                        className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                      >
                        {isLocating ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <MapPin className="size-3" />
                        )}
                        {isLocating ? "Getting location…" : "Use my location"}
                      </button>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Coordinates are used only for this weather lookup.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {send.isPending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border bg-white px-3 py-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> thinking…
                </div>
              </div>
            )}
            {messages.length <= 1 && (
              <div className="space-y-1.5 pt-2">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                  Try asking
                </p>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => submit(s)}
                    disabled={!user || isAuthLoading || send.isPending}
                    className="block w-full rounded-md border bg-white px-3 py-1.5 text-left text-xs hover:bg-muted"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="flex flex-col gap-2 border-t bg-white p-2"
          >
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attachments.map((a, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-[11px]"
                  >
                    <Paperclip className="size-3" />
                    <span className="max-w-[140px] truncate">{a.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label={`Remove ${a.name}`}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                <p className="w-full text-[10px] text-muted-foreground">
                  Text is extracted in your browser and sent to the AI when you send.
                </p>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 px-1">
              <button type="button" onClick={attachSavedCv} disabled={send.isPending || isReadingFiles || !user || isAuthLoading} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary hover:underline disabled:opacity-50">
                <FileText className="size-3.5" /> Use my saved CV
              </button>
              <span className="text-right text-[10px] text-muted-foreground">Only shared when you send</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                accept=".pdf,.docx,.txt,.md"
                onChange={async (e) => {
                  const files = Array.from(e.target.files ?? []);
                  const availableSlots = MAX_CHAT_ATTACHMENTS - attachments.length;
                  if (availableSlots <= 0) {
                    toast.error(`You can attach up to ${MAX_CHAT_ATTACHMENTS} documents.`);
                    if (fileRef.current) fileRef.current.value = "";
                    return;
                  }
                  const filesToRead = files.slice(0, availableSlots);
                  if (files.length > availableSlots) {
                    toast.warning(`Only ${availableSlots} more document(s) can be attached.`);
                  }
                  setIsReadingFiles(true);
                  try {
                    const extracted: ChatAttachment[] = [];
                    for (const file of filesToRead) {
                      try {
                        extracted.push(await extractChatAttachment(file));
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Could not read the file.");
                      }
                    }

                    let remainingChars =
                      MAX_TOTAL_ATTACHMENT_CHARS -
                      attachments.reduce((total, attachment) => total + attachment.text.length, 0);
                    const ready: ChatAttachment[] = [];
                    for (const attachment of extracted) {
                      if (remainingChars <= 0) break;
                      const text = attachment.text.slice(0, remainingChars);
                      ready.push({
                        ...attachment,
                        text,
                        truncated: attachment.truncated || text.length < attachment.text.length,
                      });
                      remainingChars -= text.length;
                    }
                    if (ready.length < extracted.length) {
                      toast.warning(
                        "Some document text was shortened to fit the chat context limit.",
                      );
                    }
                    setAttachments((prev) => [...prev, ...ready]);
                  } finally {
                    setIsReadingFiles(false);
                    if (fileRef.current) fileRef.current.value = "";
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={send.isPending || isReadingFiles || !user || isAuthLoading}
                className="rounded-md border p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                aria-label="Attach file"
                title="Attach a PDF, DOCX, TXT, or Markdown file"
              >
                {isReadingFiles ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Paperclip className="size-4" />
                )}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={4_000}
                disabled={!user || isAuthLoading}
                placeholder={user ? "Ask about this page, careers, or your CV…" : "Sign in to chat with the TalentBD AI coach…"}
                className="flex-1 rounded-md border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
              <button
                type="submit"
                disabled={
                  send.isPending ||
                  !user ||
                  isAuthLoading ||
                  isLocating ||
                  isReadingFiles ||
                  (!input.trim() && attachments.length === 0)
                }
                className="rounded-md p-2 text-white disabled:opacity-50"
                style={{ background: "var(--color-primary)" }}
                aria-label="Send"
              >
                <Send className="size-4" />
              </button>
            </div>
          </form>
        </div>
  );
}
