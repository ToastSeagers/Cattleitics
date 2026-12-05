-- ============================================
-- Cattleitics security fixes (5 December 2026)
-- Run this once in the Supabase SQL Editor.
-- It is safe to run more than once.
-- ============================================

-- --------------------------------------------
-- 1. Stop users promoting themselves to superadmin
-- --------------------------------------------
-- The "Users can update own profile" policy lets a signed-in user change any
-- column on their own profile row, including global_role. Anyone could set
-- global_role = 'superadmin' from the browser and then read every farm.
--
-- This trigger blocks any change to global_role that comes through the app
-- (where auth.uid() is set). You can still change it yourself from the SQL
-- Editor, where auth.uid() is NULL.

CREATE OR REPLACE FUNCTION public.protect_global_role()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;  -- SQL Editor, signup trigger or service role
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.global_role := 'user';
  ELSIF NEW.global_role IS DISTINCT FROM OLD.global_role THEN
    RAISE EXCEPTION 'global_role can only be changed by the database owner';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS protect_global_role ON public.profiles;
CREATE TRIGGER protect_global_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_global_role();

-- Check who is a superadmin right now. It should be only you.
-- SELECT p.id, u.email, p.global_role
--   FROM profiles p JOIN auth.users u ON u.id = p.id
--  WHERE p.global_role = 'superadmin';

-- --------------------------------------------
-- 2. Task category
-- --------------------------------------------
-- The app has always had a task category (Vaccination, Dipping, ...) but the
-- tasks table had nowhere to store it.

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS category TEXT;

-- Older rows were saved as 'pending'; the app uses 'Pending' / 'Completed'.
UPDATE public.tasks SET status = initcap(status) WHERE status <> initcap(status);

-- --------------------------------------------
-- 3. The team-members view showed every farm to everyone
-- --------------------------------------------
-- farm_members_with_profiles ran with the owner's rights, so it skipped
-- row-level security: anyone, even without signing in, could list every
-- farm's members and their names. Make it obey the caller's permissions.

ALTER VIEW public.farm_members_with_profiles SET (security_invoker = true);
REVOKE ALL ON public.farm_members_with_profiles FROM anon;

-- With the view now obeying row-level security, people need permission to
-- see the names of others on the same farm.
CREATE OR REPLACE FUNCTION public.shares_farm_with(other_user UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM farm_members mine
      JOIN farm_members theirs ON theirs.farm_id = mine.farm_id
     WHERE mine.user_id = auth.uid() AND theirs.user_id = other_user
  );
$$;

DROP POLICY IF EXISTS "Farm members can view co-member profiles" ON public.profiles;
CREATE POLICY "Farm members can view co-member profiles"
  ON public.profiles FOR SELECT USING (public.shares_farm_with(id));

-- --------------------------------------------
-- 4. Email lookup was open to everyone
-- --------------------------------------------
-- find_user_by_email could be called by anyone, signed in or not, to test
-- whether an email address has an account. Only farm owners and admins
-- (who need it to add a team member) may use it now.

CREATE OR REPLACE FUNCTION public.find_user_by_email(user_email TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  found_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  IF NOT (public.is_superadmin() OR EXISTS (
    SELECT 1 FROM farm_members
     WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
  )) THEN
    RETURN NULL;
  END IF;
  SELECT id INTO found_id FROM auth.users
   WHERE lower(email) = lower(trim(user_email)) LIMIT 1;
  RETURN found_id;
END;
$$;

REVOKE ALL ON FUNCTION public.find_user_by_email(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_user_by_email(TEXT) TO authenticated;

-- --------------------------------------------
-- 5. Creating a farm at signup did not work
-- --------------------------------------------
-- The app inserted the farm and then the owner's membership as two separate
-- steps, and the policies reject both for someone who is not a member yet.
-- New users ended up on the "Awaiting Farm Access" screen. This function
-- does both steps together, for the signed-in user only.

CREATE OR REPLACE FUNCTION public.create_farm(farm_name TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  new_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  IF coalesce(trim(farm_name), '') = '' THEN
    RAISE EXCEPTION 'Farm name is required';
  END IF;
  IF (SELECT count(*) FROM farms WHERE created_by = auth.uid()) >= 5 THEN
    RAISE EXCEPTION 'You have reached the limit of 5 farms';
  END IF;

  INSERT INTO farms (name, created_by) VALUES (trim(farm_name), auth.uid())
  RETURNING id INTO new_id;
  INSERT INTO farm_members (farm_id, user_id, role) VALUES (new_id, auth.uid(), 'owner');
  UPDATE profiles SET active_farm_id = new_id WHERE id = auth.uid();
  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_farm(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_farm(TEXT) TO authenticated;

-- --------------------------------------------
-- 6. Farm owners could not delete their own farm
-- --------------------------------------------
-- The old policy compared farm_members.farm_id with farm_members.id (a typo
-- for farms.id), which is never true.

DROP POLICY IF EXISTS "Farm owner can delete farm" ON public.farms;
CREATE POLICY "Farm owner can delete farm"
  ON public.farms FOR DELETE USING (
    public.is_superadmin() OR EXISTS (
      SELECT 1 FROM farm_members fm
       WHERE fm.farm_id = farms.id AND fm.user_id = auth.uid() AND fm.role = 'owner'
    )
  );
