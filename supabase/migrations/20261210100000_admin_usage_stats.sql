-- Usage statistics for the Admin Panel. Super admins only: the check is inside the
-- function, so calling it as anyone else raises an error and returns nothing.
CREATE OR REPLACE FUNCTION public.admin_usage_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'generated_at', now(),
    'totals', jsonb_build_object(
      'accounts', (SELECT count(*) FROM auth.users),
      'accounts_unconfirmed', (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NULL),
      'accounts_new_30d', (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '30 days'),
      'accounts_active_7d', (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '7 days'),
      'accounts_active_30d', (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '30 days'),
      'accounts_without_farm', (SELECT count(*) FROM auth.users u WHERE NOT EXISTS (SELECT 1 FROM farm_members m WHERE m.user_id = u.id)),
      'farms', (SELECT count(*) FROM farms),
      'farms_new_30d', (SELECT count(*) FROM farms WHERE created_at > now() - interval '30 days'),
      'farms_empty', (SELECT count(*) FROM farms f WHERE NOT EXISTS (SELECT 1 FROM cattle c WHERE c.farm_id = f.id)),
      'cattle', (SELECT count(*) FROM cattle),
      'history', (SELECT count(*) FROM cattle_history),
      'tasks', (SELECT count(*) FROM tasks),
      'paddocks', (SELECT count(*) FROM paddocks)
    ),
    'accounts', COALESCE((
      SELECT jsonb_agg(a ORDER BY a.created_at DESC) FROM (
        SELECT u.id, u.email, p.owner_name AS name, COALESCE(p.global_role, 'user') AS global_role,
               u.created_at, u.last_sign_in_at, (u.email_confirmed_at IS NOT NULL) AS confirmed,
               (SELECT count(*) FROM farm_members m WHERE m.user_id = u.id) AS farm_count
        FROM auth.users u LEFT JOIN profiles p ON p.id = u.id
      ) a), '[]'::jsonb),
    'farms', COALESCE((
      SELECT jsonb_agg(f ORDER BY f.created_at DESC) FROM (
        SELECT fa.id, fa.name, fa.created_at,
               (SELECT COALESCE(NULLIF(p.owner_name, ''), u.email)
                  FROM farm_members m JOIN auth.users u ON u.id = m.user_id LEFT JOIN profiles p ON p.id = m.user_id
                 WHERE m.farm_id = fa.id AND m.role = 'owner' LIMIT 1) AS owner,
               (SELECT count(*) FROM farm_members m WHERE m.farm_id = fa.id) AS members,
               (SELECT count(*) FROM cattle c WHERE c.farm_id = fa.id) AS cattle,
               (SELECT count(*) FROM paddocks pd WHERE pd.farm_id = fa.id) AS paddocks,
               (SELECT count(*) FROM tasks t WHERE t.farm_id = fa.id) AS tasks,
               (SELECT count(*) FROM cattle_history h WHERE h.farm_id = fa.id) AS history,
               GREATEST(
                 (SELECT max(c.updated_at) FROM cattle c WHERE c.farm_id = fa.id),
                 (SELECT max(h.created_at) FROM cattle_history h WHERE h.farm_id = fa.id),
                 (SELECT max(t.created_at) FROM tasks t WHERE t.farm_id = fa.id)
               ) AS last_change
        FROM farms fa
      ) f), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_usage_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_usage_stats() TO authenticated;
