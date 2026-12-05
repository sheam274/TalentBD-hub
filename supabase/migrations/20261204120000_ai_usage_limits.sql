CREATE TABLE IF NOT EXISTS public.ai_usage_windows (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation TEXT NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (user_id, operation)
);

ALTER TABLE public.ai_usage_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage_windows FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_usage_windows TO service_role;

CREATE OR REPLACE FUNCTION public.consume_ai_usage(
  p_user_id UUID,
  p_operation TEXT,
  p_limit INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_allowed BOOLEAN;
BEGIN
  IF p_user_id IS NULL OR p_operation NOT IN (
    'chat', 'cv_suggest', 'cv_analyze', 'interview_start', 'interview_evaluate', 'interview_finalize'
  ) OR p_limit < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid AI usage limiter arguments';
  END IF;

  INSERT INTO public.ai_usage_windows AS current_window
    (user_id, operation, window_started_at, request_count)
  VALUES (p_user_id, p_operation, v_now, 1)
  ON CONFLICT (user_id, operation) DO UPDATE
    SET window_started_at = CASE
          WHEN current_window.window_started_at <= v_now - make_interval(secs => p_window_seconds)
            THEN v_now ELSE current_window.window_started_at END,
        request_count = CASE
          WHEN current_window.window_started_at <= v_now - make_interval(secs => p_window_seconds)
            THEN 1 ELSE LEAST(current_window.request_count + 1, p_limit + 1) END
  RETURNING request_count <= p_limit INTO v_allowed;

  RETURN v_allowed;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_usage(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_usage(UUID, TEXT, INTEGER, INTEGER) TO service_role;

-- Keep the counter table bounded even if users stop returning.
CREATE OR REPLACE FUNCTION public.prune_ai_usage_windows()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.ai_usage_windows
  WHERE window_started_at < clock_timestamp() - INTERVAL '2 days';
$$;
REVOKE ALL ON FUNCTION public.prune_ai_usage_windows() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_ai_usage_windows() TO service_role;

-- Candidates can read their own question content, but only server-side
-- service-role functions may read the answer key column.
REVOKE SELECT ON public.interview_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, session_id, idx, prompt, question_type, choices, expected_topic, created_at)
  ON public.interview_questions TO authenticated;
