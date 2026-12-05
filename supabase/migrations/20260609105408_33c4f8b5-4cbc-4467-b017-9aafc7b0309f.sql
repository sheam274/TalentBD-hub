-- Interview practice tables and owner-scoped access policies.
CREATE TABLE public.interview_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  discipline TEXT NOT NULL,
  role TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  mode TEXT NOT NULL,
  total_questions INT NOT NULL DEFAULT 0,
  score INT,
  overall_feedback TEXT,
  status TEXT NOT NULL DEFAULT 'in_progress',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interview_sessions TO authenticated;
GRANT ALL ON public.interview_sessions TO service_role;
ALTER TABLE public.interview_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "is_select_own" ON public.interview_sessions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "is_insert_own" ON public.interview_sessions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "is_update_own" ON public.interview_sessions
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "is_delete_own" ON public.interview_sessions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX idx_is_user ON public.interview_sessions (user_id, started_at DESC);

CREATE TABLE public.interview_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  idx INT NOT NULL,
  prompt TEXT NOT NULL,
  question_type TEXT NOT NULL DEFAULT 'open',
  choices JSONB,
  correct_answer TEXT,
  expected_topic TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interview_questions TO authenticated;
GRANT ALL ON public.interview_questions TO service_role;
ALTER TABLE public.interview_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "iq_select_own" ON public.interview_questions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.interview_sessions s
    WHERE s.id = session_id AND s.user_id = auth.uid()
  ));
CREATE POLICY "iq_insert_own" ON public.interview_questions
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.interview_sessions s
    WHERE s.id = session_id AND s.user_id = auth.uid()
  ));
CREATE INDEX idx_iq_session ON public.interview_questions (session_id, idx);

CREATE TABLE public.interview_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.interview_questions(id) ON DELETE CASCADE,
  answer_text TEXT,
  transcript TEXT,
  media_path TEXT,
  score INT,
  feedback TEXT,
  strengths TEXT,
  weaknesses TEXT,
  evaluated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (question_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interview_answers TO authenticated;
GRANT ALL ON public.interview_answers TO service_role;
ALTER TABLE public.interview_answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ia_select_own" ON public.interview_answers
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.interview_sessions s
    WHERE s.id = session_id AND s.user_id = auth.uid()
  ));
CREATE POLICY "ia_insert_own" ON public.interview_answers
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.interview_sessions s
    WHERE s.id = session_id AND s.user_id = auth.uid()
  ));
CREATE POLICY "ia_update_own" ON public.interview_answers
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.interview_sessions s
    WHERE s.id = session_id AND s.user_id = auth.uid()
  ));
CREATE INDEX idx_ia_session ON public.interview_answers (session_id);
