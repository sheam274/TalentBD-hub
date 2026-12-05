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
