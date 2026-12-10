-- Applied to the live database on 2026-12-05 (migration name: harden_functions_and_indexes).
-- Safe to run again.

-- 1. Pin search_path on every SECURITY DEFINER / helper function
ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;
ALTER FUNCTION public.protect_global_role() SET search_path = public, pg_temp;
ALTER FUNCTION public.is_superadmin() SET search_path = public, pg_temp;
ALTER FUNCTION public.user_has_farm_access(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.user_is_farm_admin(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.shares_farm_with(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.find_user_by_email(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.create_farm(text) SET search_path = public, pg_temp;

-- 2. Trigger functions never need to be callable through the API
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_global_role() FROM PUBLIC, anon, authenticated;

-- 3. Helper functions: signed-in users only.
--    Side effect: an anonymous query on any table now fails with
--    "permission denied for function user_has_farm_access" instead of returning no rows.
REVOKE EXECUTE ON FUNCTION public.is_superadmin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_has_farm_access(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_is_farm_admin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.shares_farm_with(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_superadmin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_farm_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_is_farm_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shares_farm_with(uuid) TO authenticated;

-- 4. Indexes for the foreign keys the app filters and joins on
CREATE INDEX IF NOT EXISTS cattle_history_cattle_id_idx ON public.cattle_history (cattle_id);
CREATE INDEX IF NOT EXISTS cattle_history_farm_id_idx ON public.cattle_history (farm_id);
CREATE INDEX IF NOT EXISTS tasks_farm_id_idx ON public.tasks (farm_id);
CREATE INDEX IF NOT EXISTS farm_members_user_id_idx ON public.farm_members (user_id);
