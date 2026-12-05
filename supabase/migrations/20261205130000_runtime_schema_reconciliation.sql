-- Bring existing project databases up to the final runtime schema without
-- replaying historical migrations that contain non-idempotent DDL or data cleanup.

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION private.is_company_member(_user_id uuid, _company_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.company_members
    WHERE user_id = _user_id AND company_id = _company_id
  )
$$;

CREATE OR REPLACE FUNCTION private.is_app_employer(_user_id uuid, _app_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.job_applications a
    JOIN public.job_marketplace j ON j.id = a.job_id
    JOIN public.company_members m ON m.company_id = j.company_id
    WHERE a.id = _app_id AND m.user_id = _user_id
  )
$$;

DROP FUNCTION IF EXISTS public.has_role(uuid, public.app_role);
DROP FUNCTION IF EXISTS public.is_company_member(uuid, uuid);
DROP FUNCTION IF EXISTS public.is_app_employer(uuid, uuid);

REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_company_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_app_employer(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_company_member(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_app_employer(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.slugify_company(_name text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT trim(both '-' from regexp_replace(lower(coalesce(_name, '')), '[^a-z0-9]+', '-', 'g'))
$$;

CREATE OR REPLACE FUNCTION public.default_company_logo(_name text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT 'https://ui-avatars.com/api/?name=' ||
    replace(coalesce(_name, 'Company'), ' ', '+') ||
    '&background=E85D3A&color=fff&size=256&bold=true&format=png'
$$;

CREATE OR REPLACE FUNCTION public.sync_company_from_job()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  co_id uuid;
  co_slug text;
BEGIN
  IF NEW.company IS NULL OR length(trim(NEW.company)) = 0 THEN
    RETURN NEW;
  END IF;

  co_slug := public.slugify_company(NEW.company);
  SELECT id INTO co_id
  FROM public.companies
  WHERE id = NEW.company_id OR name = NEW.company OR slug = co_slug
  LIMIT 1;

  IF co_id IS NULL THEN
    INSERT INTO public.companies (name, slug, logo_url, location)
    VALUES (NEW.company, co_slug, public.default_company_logo(NEW.company), NEW.location)
    RETURNING id INTO co_id;
  ELSE
    UPDATE public.companies
    SET logo_url = coalesce(nullif(logo_url, ''), public.default_company_logo(name)),
        location = coalesce(location, NEW.location)
    WHERE id = co_id;
  END IF;

  NEW.company_id := co_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_company_from_job ON public.job_marketplace;
CREATE TRIGGER trg_sync_company_from_job
BEFORE INSERT OR UPDATE OF company, company_id ON public.job_marketplace
FOR EACH ROW EXECUTE FUNCTION public.sync_company_from_job();

-- Interview media is private; object paths must start with the caller's user ID.
INSERT INTO storage.buckets (id, name, public)
VALUES ('interview-media', 'interview-media', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS interview_media_select_own ON storage.objects;
CREATE POLICY interview_media_select_own ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'interview-media' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS interview_media_insert_own ON storage.objects;
CREATE POLICY interview_media_insert_own ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'interview-media' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS interview_media_update_own ON storage.objects;
CREATE POLICY interview_media_update_own ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'interview-media' AND auth.uid()::text = (storage.foldername(name))[1])
WITH CHECK (bucket_id = 'interview-media' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS interview_media_delete_own ON storage.objects;
CREATE POLICY interview_media_delete_own ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'interview-media' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Quiz answer keys remain unavailable to browser roles; admins may read via RLS
-- using the column grants established by the preceding security migration.
DROP POLICY IF EXISTS quizzes_admin_read ON public.skill_quizzes;
CREATE POLICY quizzes_admin_read ON public.skill_quizzes
FOR SELECT TO authenticated
USING (private.has_role(auth.uid(), 'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acct text := COALESCE(NEW.raw_user_meta_data->>'account_type', 'student');
  cname text := NEW.raw_user_meta_data->>'company_name';
  cweb text := NEW.raw_user_meta_data->>'company_website';
  new_company_id uuid;
  slugged text;
BEGIN
  INSERT INTO public.profiles (id, name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'name', NEW.email))
  ON CONFLICT (id) DO NOTHING;

  IF acct = 'employer' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'employer')
    ON CONFLICT (user_id, role) DO NOTHING;

    IF cname IS NOT NULL AND length(trim(cname)) > 0 THEN
      slugged := regexp_replace(lower(cname), '[^a-z0-9]+', '-', 'g');
      INSERT INTO public.companies (name, slug, website)
      VALUES (cname, slugged || '-' || substr(NEW.id::text, 1, 6), cweb)
      RETURNING id INTO new_company_id;

      INSERT INTO public.company_members (company_id, user_id, role)
      VALUES (new_company_id, NEW.id, 'owner');
    END IF;
  ELSE
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'student')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.default_company_logo(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.slugify_company(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_company_from_job() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_external_jobs_cache() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.write_audit_log() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS quizzes_public_read ON public.skill_quizzes;
DROP POLICY IF EXISTS credentials_insert_own ON public.user_credentials;
REVOKE ALL ON TABLE public.skill_quizzes FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.skill_quizzes TO authenticated;
GRANT ALL ON TABLE public.skill_quizzes TO service_role;

DO $$
DECLARE
  t text;
  pol_name text;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    pol_name := 'admin_full_access_' || t;
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_name, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR ALL TO authenticated USING (private.has_role(auth.uid(), ''admin''::app_role)) WITH CHECK (private.has_role(auth.uid(), ''admin''::app_role))',
      pol_name, t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'profiles'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'cv_records'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.cv_records';
  END IF;
END
$$;

ALTER TABLE public.profiles REPLICA IDENTITY FULL;
ALTER TABLE public.cv_records REPLICA IDENTITY FULL;

-- These privileges bypass row-level security and are not needed by browser roles.
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

UPDATE public.learning_modules AS modules
SET video_url = seeds.video_url
FROM (VALUES
  ('cse', 'web-development', 'https://www.youtube.com/embed/G3e-cpL7ofc'),
  ('cse', 'networking', 'https://www.youtube.com/embed/IPvYjXCsTg8'),
  ('cse', 'data-science', 'https://www.youtube.com/embed/ua-CiDNNj30'),
  ('cse', 'mobile-app', 'https://www.youtube.com/embed/0-S5a0eXPoc'),
  ('cse', '3d-animation', 'https://www.youtube.com/embed/nIoXOplUvAw'),
  ('cse', 'digital-marketing', 'https://www.youtube.com/embed/bixR-KIJKYM'),
  ('eee', 'power-systems', 'https://www.youtube.com/embed/0xrnK6shVAk'),
  ('eee', 'vlsi', 'https://www.youtube.com/embed/wjLDxk_Rd-w'),
  ('eee', 'automation', 'https://www.youtube.com/embed/RH6BIxPe2Bg'),
  ('civil', 'structural', 'https://www.youtube.com/embed/zpgyEgdnGsM'),
  ('civil', 'cad', 'https://www.youtube.com/embed/UxyVZB4dhcs'),
  ('civil', 'project-management', 'https://www.youtube.com/embed/CmCQTN_kdcU')
) AS seeds(discipline, section_slug, video_url)
WHERE modules.discipline = seeds.discipline
  AND modules.section_slug = seeds.section_slug
  AND (modules.video_url IS NULL OR modules.video_url = '');
