import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { startExamAttempt, submitExamAttempt } from "@/lib/learning.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Award, Filter, RefreshCw, CheckCircle2, XCircle, BookOpen, ArrowRight } from "lucide-react";

type ExamId = "bb-ad-it" | "govt-it" | "big-tech" | "all";

const EXAMS: Record<ExamId, { label: string; blurb: string; slugs: string[] }> = {
  "bb-ad-it": {
    label: "Bangladesh Bank AD (IT)",
    blurb: "Networking, DBMS, OS, DS & Algo, security — the BB AD-IT core.",
    slugs: ["networking", "databases", "operating-systems", "data-structures", "algorithms", "cybersecurity"],
  },
  "govt-it": {
    label: "Govt IT / BCS (Technical)",
    blurb: "Fundamentals asked in BCS, BPSC & BASIS-style IT exams.",
    slugs: ["operating-systems", "networking", "databases", "web-development", "cybersecurity", "oop"],
  },
  "big-tech": {
    label: "Big Tech Interview",
    blurb: "FAANG-style DS/Algo, system design, OOP & CP patterns.",
    slugs: ["data-structures", "algorithms", "system-design", "oop", "competitive-programming"],
  },
  all: {
    label: "All CSE topics",
    blurb: "Every CSE module quiz in one mixed pool.",
    slugs: [
      "networking","databases","operating-systems","data-structures","algorithms",
      "cybersecurity","web-development","system-design","oop","competitive-programming",
      "machine-learning","cloud-devops","git-github",
    ],
  },
};

const EXAM_IDS: ExamId[] = ["bb-ad-it", "govt-it", "big-tech", "all"];

export const Route = createFileRoute("/learn/exam-prep")({
  validateSearch: (search: Record<string, unknown>): { exam: ExamId } => {
    const raw = search.exam;
    const exam = EXAM_IDS.includes(raw as ExamId) ? (raw as ExamId) : "bb-ad-it";
    return { exam };
  },
  head: () => ({ meta: [
    { title: "IT Job Exam Prep — BB AD-IT, Govt IT, Big Tech | TalentBD" },
    { name: "description", content: "Targeted quizzes by exam type for Bangladesh Bank AD-IT, government IT recruitment, and big-tech interviews." },
  ]}),
  component: ExamPrep,
});

function ExamPrep() {
  const { exam } = Route.useSearch();
  const cfg = EXAMS[exam];
  const navigate = useNavigate({ from: Route.fullPath });
  const startFn = useServerFn(startExamAttempt);
  const submitFn = useServerFn(submitExamAttempt);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [attempt, setAttempt] = useState<Awaited<ReturnType<typeof startFn>> | null>(null);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const start = useMutation({
    mutationFn: () => startFn({ data: { exam } }),
    onSuccess: (value) => {
      setAttempt(value);
      setAnswers({});
      setResults({});
      setSubmitted(false);
      setActionError(null);
    },
    onError: (error) => setActionError(error.message),
  });
  const submit = useMutation({
    mutationFn: () => {
      if (!attempt) throw new Error("Start an exam attempt first.");
      return submitFn({ data: { attemptId: attempt.attemptId, answers } });
    },
    onSuccess: (value) => {
      setResults(value.results);
      setSubmitted(true);
      setActionError(null);
    },
    onError: (error) => setActionError(error.message),
  });

  const questions = useMemo(() => attempt?.questions ?? [], [attempt]);
  const score = questions.reduce((sum, question) => sum + (results[question.id] ? 1 : 0), 0);
  const pct = questions.length ? Math.round((score / questions.length) * 100) : 0;
  const incorrect = submitted ? questions.filter((question) => results[question.id] === false) : [];
  const unanswered = submitted ? questions.filter((question) => !answers[question.id]) : [];

  function resetAttempt() {
    setAttempt(null);
    setAnswers({});
    setResults({});
    setSubmitted(false);
    setActionError(null);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-6 page-enter">
      <div className="rounded-3xl border bg-gradient-to-br from-white to-[color-mix(in_oklab,var(--color-primary)_10%,white)] p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          <Filter className="size-3.5" /> Exam-targeted practice
        </div>
        <h1 className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight">IT Job Exam Prep</h1>
        <p className="mt-2 max-w-2xl text-sm sm:text-base text-muted-foreground">{cfg.blurb}</p>

        <div className="mt-5 flex flex-wrap gap-2">
          <div className="w-full sm:w-72">
            <Select
              value={exam}
              onValueChange={(v) => {
                resetAttempt();
                navigate({ search: { exam: v as ExamId } });
              }}
            >
              <SelectTrigger aria-label="Exam type" className="bg-white">
                <SelectValue placeholder="Choose exam type" />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(EXAMS) as ExamId[]).map((id) => (
                  <SelectItem key={id} value={id}>{EXAMS[id].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(Object.keys(EXAMS) as ExamId[]).map((id) => (
            <Link
              key={id}
              to="/learn/exam-prep"
              search={{ exam: id }}
              onClick={resetAttempt}
              className={`hidden sm:inline-flex rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                id === exam
                  ? "bg-[var(--color-primary)] text-white border-transparent shadow"
                  : "bg-white hover:bg-muted"
              }`}
            >
              {EXAMS[id].label}
            </Link>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {cfg.slugs.map((s: string) => (
            <Badge key={s} variant="outline" className="bg-white/70">
              <Link to="/learn/$discipline/$topic" params={{ discipline: "Computer Science", topic: s }}>{s}</Link>
            </Badge>
          ))}
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between gap-3 flex-wrap">
        <div className="text-sm text-muted-foreground">
          <span className="mr-2 inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--color-primary)_12%,white)] px-2.5 py-1 text-xs font-semibold text-[var(--color-primary)]">
            <Filter className="size-3" /> {cfg.label}
          </span>
          {attempt ? `${questions.length} questions · pass mark 80%` : "Start an attempt to load a randomized question set."}
        </div>
        <div className="flex items-center gap-2">
          {!attempt && (
            <Button size="sm" onClick={() => start.mutate()} disabled={start.isPending}>
              {start.isPending ? "Starting…" : "Start exam"}
            </Button>
          )}
          {submitted && (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${pct >= 80 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
              <Award className="size-4" /> {score}/{questions.length} · {pct}%
            </span>
          )}
        </div>
      </div>

      {actionError && (
        <p role="alert" className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {!attempt && (
        <Card className="mt-4 p-6 text-center text-sm text-muted-foreground">
          Your question set is selected when you start. You can resume an unfinished attempt if you return later.
        </Card>
      )}

      <div className="mt-4 grid gap-4">
        {submitted && (
          <Card className={`p-5 border-2 ${pct >= 80 ? "border-emerald-300 bg-emerald-50/50" : "border-amber-300 bg-amber-50/50"}`}>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Exam review</div>
                <h2 className="mt-1 text-xl font-bold">
                  {pct >= 80 ? "Passed" : "Keep practising"} · {cfg.label} — {score}/{questions.length} ({pct}%)
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {questions.length - incorrect.length} correct · {incorrect.length - unanswered.length} wrong · {unanswered.length} skipped
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => start.mutate()} disabled={start.isPending}>
                <RefreshCw className="size-4" /> Retake {cfg.label}
              </Button>
            </div>
            {incorrect.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Review these modules</div>
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set(incorrect.map((q) => q.module_slug))).filter(Boolean).map((slug) => (
                    <Link
                      key={slug}
                      to="/learn/$discipline/$topic"
                      params={{ discipline: "Computer Science", topic: slug }}
                      className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-xs font-medium hover:bg-muted"
                    >
                      <BookOpen className="size-3.5" /> {slug} <ArrowRight className="size-3" />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </Card>
        )}
        {questions.map((qq, idx) => {
          const chosen = answers[qq.id];
          const isRight = submitted && results[qq.id] === true;
          const isSkipped = submitted && !chosen;
          return (
            <Card key={qq.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Q{idx + 1} · {qq.module_title}
                  </div>
                  <div className="mt-1 font-medium">{qq.question}</div>
                </div>
                {submitted && (
                  <span className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    isRight ? "bg-emerald-100 text-emerald-700" : isSkipped ? "bg-muted text-muted-foreground" : "bg-rose-100 text-rose-700"
                  }`}>
                    {isRight ? <><CheckCircle2 className="size-3" /> Correct</> : isSkipped ? "Skipped" : <><XCircle className="size-3" /> Incorrect</>}
                  </span>
                )}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {(qq.choices as string[]).map((c: string) => {
                  const isChosen = chosen === c;
                  const isWrong = submitted && isChosen && results[qq.id] === false;
                  return (
                    <button
                      key={c}
                      type="button"
                      disabled={submitted}
                      onClick={() => setAnswers((a) => ({ ...a, [qq.id]: c }))}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                        isWrong
                          ? "border-rose-400 bg-rose-50"
                          : isChosen
                          ? "border-[var(--color-primary)] bg-[color-mix(in_oklab,var(--color-primary)_10%,white)]"
                          : "hover:bg-muted"
                      }`}
                    >
                      <span>{c}</span>
                      {isWrong && <XCircle className="size-4 text-rose-600" />}
                    </button>
                  );
                })}
              </div>
              {submitted && (
                <div className="mt-4 rounded-lg border bg-muted/40 p-3 text-sm">
                  <p className="text-muted-foreground">
                    {isRight
                      ? "Correct. Revisit the module to reinforce the concept."
                      : isSkipped
                        ? "You skipped this question. Revisit the module and try another practice set."
                        : "Incorrect. The answer key is not revealed after submission; revisit the module to review the concept."}
                  </p>
                  {qq.module_slug && (
                    <Link
                      to="/learn/$discipline/$topic"
                      params={{ discipline: "Computer Science", topic: qq.module_slug }}
                      className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[var(--color-primary)] hover:underline"
                    >
                      Open {qq.module_title} <ArrowRight className="size-3.5" />
                    </Link>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {attempt && questions.length > 0 && (
        <div className="mt-6 flex justify-end">
          {!submitted ? (
            <Button
              onClick={() => submit.mutate()}
              disabled={submit.isPending || Object.keys(answers).length !== questions.length}
            >
              {submit.isPending ? "Scoring…" : "Submit exam"}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => start.mutate()} disabled={start.isPending}>
              Retake
            </Button>
          )}
        </div>
      )}
    </div>
  );
}