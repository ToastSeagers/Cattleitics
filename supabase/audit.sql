-- Run each query in the Supabase SQL Editor and save the results.
-- They only read; nothing is changed.

-- 1. Every row-level security policy
SELECT tablename, policyname, cmd, qual, with_check
  FROM pg_policies WHERE schemaname = 'public'
 ORDER BY tablename, cmd, policyname;

-- 2. Tables that have row-level security switched off (should be none)
SELECT relname FROM pg_class
 WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity;

-- 3. Functions, and whether they run with the owner's rights
SELECT proname, prosecdef AS security_definer, pg_get_functiondef(oid) AS definition
  FROM pg_proc WHERE pronamespace = 'public'::regnamespace;

-- 4. Views, and their options (look for security_invoker=true)
SELECT c.relname, c.reloptions, pg_get_viewdef(c.oid) AS definition
  FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v';

-- 5. Who is a superadmin
SELECT p.id, u.email, p.global_role
  FROM profiles p JOIN auth.users u ON u.id = p.id
 WHERE p.global_role = 'superadmin';
