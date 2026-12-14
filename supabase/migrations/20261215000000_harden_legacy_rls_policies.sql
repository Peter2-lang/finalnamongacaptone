-- Security hardening from the December 2026 code review.
--
-- 1. Migration 001 created FOR ALL "*_barangay_scope" policies that later migrations never dropped.
--    Postgres ORs permissive policies together, so these loose policies overrode the stricter
--    per-command policies from 003/014 and let agents and focal users insert, update and delete
--    registry rows directly through PostgREST. Browser code never writes these tables directly;
--    all writes go through the authenticated API (server connection, not subject to these policies).
-- 2. audit_logs must be append-only for application users.
-- 3. legacy_user_profiles (emails, phones, roles) had no RLS.
-- 4. Admins could change any user's role/permissions (including their own) through PostgREST.
--
-- Review with `npx supabase db push --dry-run` before applying. Idempotent and safe to re-run.

DO $$
DECLARE
  t text;
BEGIN
  -- (1) Replace loose FOR ALL barangay policies with read-only barangay scope.
  FOREACH t IN ARRAY ARRAY['farmers', 'certificates', 'monitoring_records', 'monitoring_photos', 'mortality_records', 'registry_field_values']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_barangay_scope', t);
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = t AND column_name = 'barangay_id'
      ) THEN
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_barangay_select', t);
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.user_can_access_barangay(barangay_id))',
          t || '_barangay_select', t
        );
      END IF;
    END IF;
  END LOOP;

  -- swine_records already has per-command policies from 003/014/20261118; only remove the loose one.
  IF to_regclass('public.swine_records') IS NOT NULL THEN
    DROP POLICY IF EXISTS "swine_records_barangay_scope" ON public.swine_records;
  END IF;

  -- (2) Audit log: SELECT for admins only (policy from 003); no direct writes by app users.
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "audit_logs_barangay_scope" ON public.audit_logs;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM anon, authenticated;
  END IF;

  -- (3) Legacy profile copy: lock it down completely. Drop the table once accounts are re-invited.
  IF to_regclass('public.legacy_user_profiles') IS NOT NULL THEN
    ALTER TABLE public.legacy_user_profiles ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.legacy_user_profiles FROM anon, authenticated;
  END IF;
END
$$;

-- (4) Only a Super Admin may change roles or permissions through the client API.
-- The registry server connects without a Supabase Auth JWT (auth.uid() IS NULL) and enforces
-- its own checks, so it is not affected by this trigger.
CREATE OR REPLACE FUNCTION public.guard_user_privilege_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.role IN ('admin', 'super_admin') OR (jsonb_typeof(to_jsonb(NEW.permissions)) = 'array' AND jsonb_array_length(to_jsonb(NEW.permissions)) > 0) THEN
      RAISE EXCEPTION 'Only a Super Admin can create administrator accounts or grant permissions.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.permissions IS DISTINCT FROM OLD.permissions THEN
    RAISE EXCEPTION 'Only a Super Admin can change roles or permissions.' USING ERRCODE = '42501';
  END IF;
  IF OLD.role IN ('admin', 'super_admin') AND OLD.auth_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only a Super Admin can modify another administrator account.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_user_privilege_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_user_privilege_changes ON public.users;
CREATE TRIGGER guard_user_privilege_changes
BEFORE INSERT OR UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.guard_user_privilege_changes();
