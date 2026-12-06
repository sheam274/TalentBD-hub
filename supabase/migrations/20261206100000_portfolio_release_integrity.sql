CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempt_type text NOT NULL CHECK (attempt_type IN ('exam', 'module')),
  scope_key text NOT NULL,
  question_ids uuid[] NOT NULL CHECK (cardinality(question_ids) > 0),
  status text NOT NULL CHECK (status IN ('in_progress', 'completed')),
  score integer CHECK (score BETWEEN 0 AND 100),
  results jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK ((status = 'in_progress' AND completed_at IS NULL) OR (status = 'completed' AND completed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS quiz_attempts_window_idx
  ON public.quiz_attempts (user_id, attempt_type, scope_key, created_at DESC);
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quiz_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.quiz_attempts TO service_role;

CREATE UNIQUE INDEX IF NOT EXISTS user_credentials_user_module_uidx
  ON public.user_credentials (user_id, module_id)
  WHERE module_id IS NOT NULL;

ALTER TABLE public.user_credentials
  ADD COLUMN IF NOT EXISTS interview_session_id uuid
  REFERENCES public.interview_sessions(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS user_credentials_interview_session_uidx
  ON public.user_credentials (interview_session_id)
  WHERE interview_session_id IS NOT NULL;

REVOKE ALL ON public.interview_questions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.interview_questions TO service_role;
DROP POLICY IF EXISTS "iq_select_own" ON public.interview_questions;
DROP POLICY IF EXISTS "iq_insert_own" ON public.interview_questions;

REVOKE INSERT, UPDATE, DELETE ON public.interview_sessions FROM authenticated;
GRANT SELECT ON public.interview_sessions TO authenticated;
DROP POLICY IF EXISTS "is_insert_own" ON public.interview_sessions;
DROP POLICY IF EXISTS "is_update_own" ON public.interview_sessions;
DROP POLICY IF EXISTS "is_delete_own" ON public.interview_sessions;

REVOKE INSERT, UPDATE, DELETE ON public.interview_answers FROM authenticated;
GRANT SELECT ON public.interview_answers TO authenticated;
DROP POLICY IF EXISTS "ia_insert_own" ON public.interview_answers;
DROP POLICY IF EXISTS "ia_update_own" ON public.interview_answers;

CREATE OR REPLACE FUNCTION public.start_exam_attempt(
  p_user_id uuid,
  p_exam_key text,
  p_question_ids uuid[],
  p_attempt_limit integer DEFAULT 3,
  p_window_seconds integer DEFAULT 86400
)
RETURNS TABLE(attempt_id uuid, question_ids uuid[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_slugs text[];
  v_attempt_id uuid;
  v_existing_questions uuid[];
  v_count integer;
BEGIN
  IF p_user_id IS NULL
     OR p_exam_key NOT IN ('bb-ad-it', 'govt-it', 'big-tech', 'all')
     OR cardinality(p_question_ids) NOT BETWEEN 1 AND 25
     OR cardinality(p_question_ids) <> (
       SELECT count(DISTINCT question_id)
       FROM unnest(p_question_ids) AS requested(question_id)
     )
     OR p_attempt_limit < 1
     OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid exam attempt request';
  END IF;

  v_slugs := CASE p_exam_key
    WHEN 'bb-ad-it' THEN ARRAY['networking','databases','operating-systems','data-structures','algorithms','cybersecurity']
    WHEN 'govt-it' THEN ARRAY['operating-systems','networking','databases','web-development','cybersecurity','oop']
    WHEN 'big-tech' THEN ARRAY['data-structures','algorithms','system-design','oop','competitive-programming']
    ELSE ARRAY['networking','databases','operating-systems','data-structures','algorithms',
      'cybersecurity','web-development','system-design','oop','competitive-programming',
      'machine-learning','cloud-devops','git-github']
  END;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_question_ids) AS requested(id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.skill_quizzes q
      JOIN public.learning_modules m ON m.id = q.module_id
      WHERE q.id = requested.id
        AND m.section_slug = ANY(v_slugs)
        AND lower(m.discipline) IN ('cse', 'computer science')
    )
  ) THEN
    RAISE EXCEPTION 'Exam contains a question outside this exam';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || ':exam:' || p_exam_key, 0)
  );

  SELECT id, quiz_attempts.question_ids
  INTO v_attempt_id, v_existing_questions
  FROM public.quiz_attempts
  WHERE user_id = p_user_id
    AND attempt_type = 'exam'
    AND scope_key = p_exam_key
    AND status = 'in_progress'
  ORDER BY created_at DESC
  LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT v_attempt_id, v_existing_questions;
    RETURN;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.quiz_attempts
  WHERE user_id = p_user_id
    AND attempt_type = 'exam'
    AND scope_key = p_exam_key
    AND created_at >= clock_timestamp() - make_interval(secs => p_window_seconds);

  IF v_count >= p_attempt_limit THEN
    RAISE EXCEPTION 'Attempt limit reached. Try again after the 24-hour window.';
  END IF;

  INSERT INTO public.quiz_attempts (user_id, attempt_type, scope_key, question_ids, status)
  VALUES (p_user_id, 'exam', p_exam_key, p_question_ids, 'in_progress')
  RETURNING id INTO v_attempt_id;

  RETURN QUERY SELECT v_attempt_id, p_question_ids;
END;
$$;

CREATE OR REPLACE FUNCTION public.grade_exam_attempt(
  p_user_id uuid,
  p_attempt_id uuid,
  p_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.quiz_attempts%ROWTYPE;
  v_total integer;
  v_correct integer;
  v_results jsonb;
  v_score integer;
BEGIN
  SELECT * INTO v_attempt
  FROM public.quiz_attempts
  WHERE id = p_attempt_id AND user_id = p_user_id AND attempt_type = 'exam'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exam attempt not found';
  END IF;
  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Exam attempt has already been submitted';
  END IF;
  IF jsonb_typeof(p_answers) <> 'object'
     OR jsonb_object_length(p_answers) <> cardinality(v_attempt.question_ids)
     OR EXISTS (
       SELECT 1 FROM unnest(v_attempt.question_ids) AS expected(id)
       WHERE NOT p_answers ? expected.id::text
     )
     OR EXISTS (
       SELECT 1 FROM jsonb_object_keys(p_answers) AS submitted(id)
       WHERE NOT (submitted.id::uuid = ANY(v_attempt.question_ids))
     ) THEN
    RAISE EXCEPTION 'Submit exactly one answer for every exam question';
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE q.correct_answer = p_answers->>q.id::text),
         jsonb_object_agg(q.id::text, q.correct_answer = p_answers->>q.id::text)
  INTO v_total, v_correct, v_results
  FROM public.skill_quizzes q
  WHERE q.id = ANY(v_attempt.question_ids)
    AND q.choices @> ARRAY[p_answers->>q.id::text];

  IF v_total <> cardinality(v_attempt.question_ids) THEN
    RAISE EXCEPTION 'One or more submitted answers are invalid';
  END IF;

  v_score := round(v_correct::numeric * 100 / v_total)::integer;
  UPDATE public.quiz_attempts
  SET status = 'completed', score = v_score, results = v_results, completed_at = clock_timestamp()
  WHERE id = v_attempt.id;

  RETURN jsonb_build_object(
    'score', v_score,
    'correct', v_correct,
    'total', v_total,
    'passed', v_score >= 80,
    'results', v_results
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.grade_module_quiz(
  p_user_id uuid,
  p_module_id uuid,
  p_answers jsonb,
  p_attempt_limit integer DEFAULT 3,
  p_window_seconds integer DEFAULT 86400
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_question_ids uuid[];
  v_attempt_id uuid;
  v_total integer;
  v_correct integer;
  v_results jsonb;
  v_score integer;
  v_module_title text;
  v_credential_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_attempt_limit < 1 OR p_window_seconds < 1
     OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'Invalid module quiz submission';
  END IF;

  SELECT title INTO v_module_title
  FROM public.learning_modules WHERE id = p_module_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Module not found';
  END IF;

  SELECT array_agg(id ORDER BY id) INTO v_question_ids
  FROM public.skill_quizzes WHERE module_id = p_module_id;
  IF v_question_ids IS NULL OR cardinality(v_question_ids) = 0 THEN
    RAISE EXCEPTION 'No quiz available';
  END IF;
  IF jsonb_object_length(p_answers) <> cardinality(v_question_ids)
     OR EXISTS (
       SELECT 1 FROM unnest(v_question_ids) AS expected(id)
       WHERE NOT p_answers ? expected.id::text
     )
     OR EXISTS (
       SELECT 1 FROM jsonb_object_keys(p_answers) AS submitted(id)
       WHERE NOT (submitted.id::uuid = ANY(v_question_ids))
     ) THEN
    RAISE EXCEPTION 'Submit exactly one answer for every module question';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || ':module:' || p_module_id::text, 0)
  );

  IF (
    SELECT count(*) FROM public.quiz_attempts
    WHERE user_id = p_user_id
      AND attempt_type = 'module'
      AND scope_key = p_module_id::text
      AND created_at >= clock_timestamp() - make_interval(secs => p_window_seconds)
  ) >= p_attempt_limit THEN
    RAISE EXCEPTION 'Attempt limit reached. Try again after the 24-hour window.';
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE q.correct_answer = p_answers->>q.id::text),
         jsonb_object_agg(q.id::text, q.correct_answer = p_answers->>q.id::text)
  INTO v_total, v_correct, v_results
  FROM public.skill_quizzes q
  WHERE q.id = ANY(v_question_ids)
    AND q.choices @> ARRAY[p_answers->>q.id::text];
  IF v_total <> cardinality(v_question_ids) THEN
    RAISE EXCEPTION 'One or more submitted answers are invalid';
  END IF;

  v_score := round(v_correct::numeric * 100 / v_total)::integer;
  INSERT INTO public.quiz_attempts
    (user_id, attempt_type, scope_key, question_ids, status, score, results, completed_at)
  VALUES
    (p_user_id, 'module', p_module_id::text, v_question_ids, 'completed', v_score, v_results, clock_timestamp())
  RETURNING id INTO v_attempt_id;

  IF v_score >= 80 THEN
    INSERT INTO public.user_credentials
      (user_id, credential_name, score, module_id)
    VALUES (p_user_id, v_module_title || ' — Certified', v_score, p_module_id)
    ON CONFLICT (user_id, module_id) WHERE module_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_credential_id;

    IF v_credential_id IS NULL THEN
      SELECT id INTO v_credential_id
      FROM public.user_credentials
      WHERE user_id = p_user_id AND module_id = p_module_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt_id,
    'score', v_score,
    'correct', v_correct,
    'total', v_total,
    'passed', v_score >= 80,
    'credential_id', v_credential_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.start_exam_attempt(uuid, text, uuid[], integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grade_exam_attempt(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grade_module_quiz(uuid, uuid, jsonb, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_exam_attempt(uuid, text, uuid[], integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.grade_exam_attempt(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.grade_module_quiz(uuid, uuid, jsonb, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_interview(
  p_session_id uuid,
  p_overall_feedback text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_session public.interview_sessions%ROWTYPE;
  v_question_count integer;
  v_answer_count integer;
  v_score integer;
  v_credential_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_session
  FROM public.interview_sessions
  WHERE id = p_session_id AND user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  IF v_session.status = 'completed' THEN
    SELECT id INTO v_credential_id
    FROM public.user_credentials
    WHERE interview_session_id = p_session_id;
    RETURN jsonb_build_object(
      'score', v_session.score,
      'overall', v_session.overall_feedback,
      'passed', v_session.score >= 80,
      'credential_id', v_credential_id,
      'already_completed', true
    );
  END IF;
  IF v_session.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Interview session cannot be finalized';
  END IF;

  SELECT count(*) INTO v_question_count
  FROM public.interview_questions WHERE session_id = p_session_id;
  SELECT count(*) INTO v_answer_count
  FROM public.interview_answers
  WHERE session_id = p_session_id AND score IS NOT NULL;

  IF v_question_count = 0
     OR v_question_count <> v_session.total_questions
     OR v_answer_count <> v_question_count THEN
    RAISE EXCEPTION 'Answer every interview question before finalizing';
  END IF;

  SELECT round(sum(a.score)::numeric / (v_question_count * 10) * 100)::integer INTO v_score
  FROM public.interview_answers a
  JOIN public.interview_questions q ON q.id = a.question_id
  WHERE q.session_id = p_session_id AND a.score IS NOT NULL;

  UPDATE public.interview_sessions
  SET score = v_score,
      overall_feedback = left(coalesce(p_overall_feedback, ''), 4000),
      status = 'completed',
      completed_at = clock_timestamp()
  WHERE id = p_session_id;

  IF v_score >= 80 THEN
    INSERT INTO public.user_credentials
      (user_id, credential_name, score, interview_session_id)
    VALUES (v_user_id, v_session.role || ' Interview — Certified', v_score, p_session_id)
    ON CONFLICT (interview_session_id) WHERE interview_session_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_credential_id;

    IF v_credential_id IS NULL THEN
      SELECT id INTO v_credential_id
      FROM public.user_credentials
      WHERE interview_session_id = p_session_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'score', v_score,
    'overall', left(coalesce(p_overall_feedback, ''), 4000),
    'passed', v_score >= 80,
    'credential_id', v_credential_id,
    'already_completed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_interview(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_interview(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_answer_after_interview_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_session_id uuid;
BEGIN
  v_session_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.session_id ELSE NEW.session_id END;
  SELECT status INTO v_status
  FROM public.interview_sessions
  WHERE id = v_session_id
  FOR UPDATE;
  IF v_status IS DISTINCT FROM 'in_progress' THEN
    RAISE EXCEPTION 'Cannot modify answers for a completed interview';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_answer_after_interview_completion ON public.interview_answers;
CREATE TRIGGER prevent_answer_after_interview_completion
BEFORE INSERT OR UPDATE OR DELETE ON public.interview_answers
FOR EACH ROW EXECUTE FUNCTION public.prevent_answer_after_interview_completion();

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'verified'
    CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.company_verification_requests (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  business_email text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text
);
ALTER TABLE public.company_verification_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_verification_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.company_verification_requests TO service_role;

DROP POLICY IF EXISTS companies_public_read ON public.companies;
CREATE POLICY companies_public_read ON public.companies
  FOR SELECT TO anon, authenticated
  USING (
    verification_status = 'verified'
    OR private.has_role(auth.uid(), 'admin'::public.app_role)
    OR private.is_company_member(auth.uid(), id)
  );
GRANT EXECUTE ON FUNCTION private.is_company_member(uuid, uuid) TO anon;

UPDATE public.companies
SET verification_status = 'pending', verified_at = NULL, verified_by = NULL
WHERE EXISTS (
  SELECT 1 FROM public.company_members members
  WHERE members.company_id = companies.id
);

CREATE OR REPLACE FUNCTION public.guard_company_verification_state()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    IF TG_OP = 'INSERT' THEN
      NEW.verification_status := 'pending';
      NEW.verified_at := NULL;
      NEW.verified_by := NULL;
    ELSE
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
        NEW.verification_status := OLD.verification_status;
        NEW.verified_at := OLD.verified_at;
        NEW.verified_by := OLD.verified_by;
      END IF;
      IF NEW.name IS DISTINCT FROM OLD.name OR NEW.website IS DISTINCT FROM OLD.website THEN
        NEW.verification_status := 'pending';
        NEW.verified_at := NULL;
        NEW.verified_by := NULL;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_company_verification_state ON public.companies;
CREATE TRIGGER guard_company_verification_state
BEFORE INSERT OR UPDATE ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.guard_company_verification_state();

CREATE OR REPLACE FUNCTION public.guard_unverified_company_job_visibility()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.company_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.companies
       WHERE id = NEW.company_id AND verification_status = 'verified'
     ) THEN
    NEW.is_live := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_unverified_company_job_visibility ON public.job_marketplace;
CREATE TRIGGER guard_unverified_company_job_visibility
BEFORE INSERT OR UPDATE OF company_id, is_live ON public.job_marketplace
FOR EACH ROW EXECUTE FUNCTION public.guard_unverified_company_job_visibility();

CREATE OR REPLACE FUNCTION public.disable_jobs_for_unverified_company()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.verification_status <> 'verified'
     AND OLD.verification_status IS DISTINCT FROM NEW.verification_status THEN
    UPDATE public.job_marketplace
    SET is_live = false
    WHERE company_id = NEW.id AND is_live;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS disable_jobs_for_unverified_company ON public.companies;
CREATE TRIGGER disable_jobs_for_unverified_company
AFTER UPDATE OF verification_status ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.disable_jobs_for_unverified_company();

UPDATE public.job_marketplace AS jobs
SET is_live = false
FROM public.companies AS companies
WHERE jobs.company_id = companies.id
  AND companies.verification_status <> 'verified'
  AND jobs.is_live;

CREATE OR REPLACE FUNCTION public.submit_company_verification(p_business_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_company_id uuid;
  v_email text := lower(btrim(p_business_email));
BEGIN
  IF auth.uid() IS NULL OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'A valid business email is required';
  END IF;

  SELECT company_id INTO v_company_id
  FROM public.company_members
  WHERE user_id = auth.uid()
  ORDER BY created_at
  LIMIT 1;
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'No company linked to this account';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.companies
    WHERE id = v_company_id AND nullif(btrim(website), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Add a company website before requesting verification';
  END IF;

  INSERT INTO public.company_verification_requests (company_id, business_email, submitted_at, reviewed_at, reviewed_by, review_note)
  VALUES (v_company_id, v_email, clock_timestamp(), NULL, NULL, NULL)
  ON CONFLICT (company_id) DO UPDATE
    SET business_email = EXCLUDED.business_email,
        submitted_at = EXCLUDED.submitted_at,
        reviewed_at = NULL,
        reviewed_by = NULL,
        review_note = NULL;

  UPDATE public.companies
  SET verification_status = 'pending', verified_at = NULL, verified_by = NULL
  WHERE id = v_company_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_employer_company(
  p_name text,
  p_website text,
  p_business_email text,
  p_logo_url text,
  p_industry text,
  p_location text,
  p_description text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_company_id uuid;
  v_email text := lower(btrim(p_business_email));
  v_previous_name text;
  v_previous_website text;
  v_previous_email text;
  v_verification_submitted boolean;
BEGIN
  IF auth.uid() IS NULL
     OR nullif(btrim(p_name), '') IS NULL
     OR p_name <> btrim(p_name)
     OR nullif(btrim(p_website), '') IS NULL
     OR p_website !~ '^https?://[^[:space:]]+$'
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Company name, website, and business email are required';
  END IF;

  SELECT company_id INTO v_company_id
  FROM public.company_members
  WHERE user_id = auth.uid()
  ORDER BY created_at
  LIMIT 1;
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'No company linked to this account';
  END IF;

  SELECT name, website INTO v_previous_name, v_previous_website
  FROM public.companies
  WHERE id = v_company_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;

  SELECT business_email INTO v_previous_email
  FROM public.company_verification_requests
  WHERE company_id = v_company_id;

  v_verification_submitted :=
    v_previous_email IS DISTINCT FROM v_email
    OR v_previous_name IS DISTINCT FROM p_name
    OR v_previous_website IS DISTINCT FROM p_website;

  UPDATE public.companies
  SET name = p_name,
      website = p_website,
      logo_url = nullif(p_logo_url, ''),
      industry = nullif(p_industry, ''),
      location = nullif(p_location, ''),
      description = nullif(p_description, '')
  WHERE id = v_company_id;

  IF v_verification_submitted THEN
    INSERT INTO public.company_verification_requests
      (company_id, business_email, submitted_at, reviewed_at, reviewed_by, review_note)
    VALUES (v_company_id, v_email, clock_timestamp(), NULL, NULL, NULL)
    ON CONFLICT (company_id) DO UPDATE
      SET business_email = EXCLUDED.business_email,
          submitted_at = EXCLUDED.submitted_at,
          reviewed_at = NULL,
          reviewed_by = NULL,
          review_note = NULL;

    UPDATE public.companies
    SET verification_status = 'pending', verified_at = NULL, verified_by = NULL
    WHERE id = v_company_id;
  END IF;

  RETURN v_verification_submitted;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_employer_company(
  p_name text,
  p_website text,
  p_business_email text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_company_id uuid;
  v_slug text;
  v_email text := lower(btrim(p_business_email));
BEGIN
  IF auth.uid() IS NULL
     OR nullif(btrim(p_name), '') IS NULL
     OR p_name <> btrim(p_name)
     OR nullif(btrim(p_website), '') IS NULL
     OR p_website !~ '^https?://'
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Company name, website, and business email are required';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':employer-company', 0)
  );
  IF EXISTS (
    SELECT 1 FROM public.company_members WHERE user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'This account is already linked to a company';
  END IF;

  v_slug := public.slugify_company(p_name) || '-' || left(auth.uid()::text, 6);
  INSERT INTO public.companies (name, slug, website, verification_status)
  VALUES (btrim(p_name), v_slug, btrim(p_website), 'pending')
  RETURNING id INTO v_company_id;

  INSERT INTO public.company_members (company_id, user_id, role)
  VALUES (v_company_id, auth.uid(), 'owner');

  INSERT INTO public.company_verification_requests (company_id, business_email)
  VALUES (v_company_id, v_email);

  RETURN v_company_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_company_verification(
  p_company_id uuid,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.has_role(auth.uid(), 'admin'::public.app_role)
     OR p_decision NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'Forbidden or invalid verification decision';
  END IF;

  IF p_decision = 'verified' AND NOT EXISTS (
    SELECT 1
    FROM public.company_verification_requests r
    JOIN public.companies c ON c.id = r.company_id
    WHERE r.company_id = p_company_id
      AND r.business_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      AND nullif(btrim(c.website), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'A company website and business email are required before approval';
  END IF;

  UPDATE public.companies
  SET verification_status = p_decision,
      verified_at = CASE WHEN p_decision = 'verified' THEN clock_timestamp() ELSE NULL END,
      verified_by = CASE WHEN p_decision = 'verified' THEN auth.uid() ELSE NULL END
  WHERE id = p_company_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;

  UPDATE public.company_verification_requests
  SET reviewed_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      review_note = left(coalesce(p_review_note, ''), 2000)
  WHERE company_id = p_company_id;

  IF p_decision = 'rejected' THEN
    UPDATE public.job_marketplace
    SET is_live = false
    WHERE company_id = p_company_id AND is_live;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_company_verification(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_employer_company(text, text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_employer_company(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_company_verification(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_company_verification(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_employer_company(text, text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_employer_company(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_company_verification(uuid, text, text) TO authenticated;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS actor_type text NOT NULL DEFAULT 'database';

CREATE OR REPLACE FUNCTION public.write_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('role', true), '')
  );
  v_actor_type text;
  v_pk text;
  v_old jsonb;
  v_new jsonb;
  v_changed text[] := ARRAY[]::text[];
  k text;
BEGIN
  v_actor_type := CASE
    WHEN v_actor IS NOT NULL THEN 'user'
    WHEN v_role = 'service_role' THEN 'service_role'
    ELSE 'database'
  END;

  IF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD) - 'cover_note';
    v_new := NULL;
    v_pk := coalesce(v_old->>'id', '');
  ELSIF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW) - 'cover_note';
    v_old := NULL;
    v_pk := coalesce(v_new->>'id', '');
  ELSE
    v_old := to_jsonb(OLD) - 'cover_note';
    v_new := to_jsonb(NEW) - 'cover_note';
    v_pk := coalesce(v_new->>'id', v_old->>'id', '');
    FOR k IN SELECT jsonb_object_keys(v_new) LOOP
      IF v_new->k IS DISTINCT FROM v_old->k THEN
        v_changed := array_append(v_changed, k);
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.audit_logs
    (actor_id, actor_type, table_name, row_pk, operation, old_data, new_data, changed_fields)
  VALUES (v_actor, v_actor_type, TG_TABLE_NAME, v_pk, TG_OP, v_old, v_new, v_changed);

  RETURN coalesce(NEW, OLD);
END;
$$;

UPDATE public.audit_logs
SET old_data = CASE WHEN old_data IS NULL THEN NULL ELSE old_data - 'cover_note' END,
    new_data = CASE WHEN new_data IS NULL THEN NULL ELSE new_data - 'cover_note' END,
    changed_fields = array_remove(changed_fields, 'cover_note')
WHERE old_data ? 'cover_note' OR new_data ? 'cover_note'
   OR 'cover_note' = ANY(changed_fields);

CREATE OR REPLACE FUNCTION public.prune_audit_logs()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted bigint;
BEGIN
  DELETE FROM public.audit_logs
  WHERE occurred_at < clock_timestamp() - interval '90 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.prune_audit_logs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_audit_logs() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $schedule$
      SELECT cron.schedule(
        'talentbd-prune-audit-logs',
        '17 3 * * *',
        'SELECT public.prune_audit_logs()'
      )
      WHERE NOT EXISTS (
        SELECT 1 FROM cron.job WHERE jobname = 'talentbd-prune-audit-logs'
      )
    $schedule$;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.ai_provider_usage (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  operation text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  status_code integer NOT NULL,
  latency_ms integer NOT NULL CHECK (latency_ms >= 0),
  input_tokens integer CHECK (input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  cost_usd numeric(12, 8),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_provider_usage_time_idx
  ON public.ai_provider_usage (occurred_at DESC);
CREATE INDEX IF NOT EXISTS ai_provider_usage_model_idx
  ON public.ai_provider_usage (provider, model, occurred_at DESC);
ALTER TABLE public.ai_provider_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_provider_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_provider_usage TO service_role;

CREATE OR REPLACE FUNCTION public.record_ai_provider_usage(
  p_user_id uuid,
  p_operation text,
  p_provider text,
  p_model text,
  p_status_code integer,
  p_latency_ms integer,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cost_usd numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.ai_provider_usage
    (user_id, operation, provider, model, status_code, latency_ms, input_tokens, output_tokens, cost_usd)
  VALUES
    (p_user_id, left(p_operation, 120), left(p_provider, 80), left(p_model, 160),
     p_status_code, p_latency_ms, p_input_tokens, p_output_tokens, p_cost_usd);
END;
$$;
REVOKE ALL ON FUNCTION public.record_ai_provider_usage(uuid, text, text, text, integer, integer, integer, integer, numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ai_provider_usage(uuid, text, text, text, integer, integer, integer, integer, numeric)
  TO service_role;
