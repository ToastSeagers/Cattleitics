-- Applied to the live database on 2026-12-05 (migration name: membership_guard_and_policy_tidy).
-- Safe to run again.

-- 1. Guard farm membership changes.
--    Owners (and superadmins) manage owners and admins; admins manage ordinary members only.
--    A farm always keeps at least one owner.
CREATE OR REPLACE FUNCTION public.guard_farm_members()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  caller uuid := auth.uid();
  caller_role text;
  the_farm uuid := COALESCE(OLD.farm_id, NEW.farm_id);
  touches_privileged boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.farm_id <> OLD.farm_id OR NEW.user_id <> OLD.user_id) THEN
    RAISE EXCEPTION 'A membership cannot be moved to another farm or person';
  END IF;

  -- Farm itself is being deleted (cascade): nothing to protect.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM farms WHERE id = the_farm) THEN
    RETURN OLD;
  END IF;

  -- Keep at least one owner, whoever is asking.
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.role = 'owner'
     AND (TG_OP = 'DELETE' OR NEW.role <> 'owner')
     AND NOT EXISTS (SELECT 1 FROM farm_members WHERE farm_id = the_farm AND role = 'owner' AND id <> OLD.id)
     AND EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
    RAISE EXCEPTION 'A farm must keep at least one owner';
  END IF;

  -- Dashboard, service role and superadmins are not restricted further.
  IF caller IS NULL OR public.is_superadmin() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- First membership of a new farm (created through create_farm).
  IF TG_OP = 'INSERT' AND NOT EXISTS (SELECT 1 FROM farm_members WHERE farm_id = the_farm) THEN
    RETURN NEW;
  END IF;

  SELECT role INTO caller_role FROM farm_members WHERE farm_id = the_farm AND user_id = caller;

  touches_privileged :=
    (TG_OP <> 'INSERT' AND OLD.role IN ('owner', 'admin')) OR
    (TG_OP <> 'DELETE' AND NEW.role IN ('owner', 'admin'));

  IF touches_privileged AND caller_role IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Only a farm owner can add, change or remove owners and admins';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_farm_members() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_farm_members ON public.farm_members;
CREATE TRIGGER guard_farm_members
  BEFORE INSERT OR UPDATE OR DELETE ON public.farm_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_farm_members();

-- 2. Farms are created only through create_farm() (which enforces the limit).
DROP POLICY IF EXISTS "Users can create farms" ON public.farms;

-- 3. Evaluate auth.uid() once per query instead of once per row.
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS "Farm owner can delete farm" ON public.farms;
CREATE POLICY "Farm owner can delete farm" ON public.farms FOR DELETE TO authenticated USING (
  (SELECT public.is_superadmin()) OR EXISTS (
    SELECT 1 FROM public.farm_members fm
    WHERE fm.farm_id = farms.id AND fm.user_id = (SELECT auth.uid()) AND fm.role = 'owner'));

-- Tested on 2026-12-05 in a rolled-back transaction:
-- create_farm ok; direct farm insert blocked; owner adds admin ok; last owner cannot leave;
-- admin adds/removes member ok; admin cannot promote self, make admins, remove owner or delete farm;
-- owner deletes farm (memberships cascade).
