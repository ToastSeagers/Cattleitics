-- Nobody becomes a member of a farm without agreeing to it.
-- Before this, an owner or admin could add any account to farm_members, and a
-- saved invitation was accepted by itself at the next sign-in. A stranger could
-- so read that person's profile, or have their herd recorded on the wrong farm.
-- Now every membership starts as an invitation, and the invited person types its
-- code, which they get from the farm's owner. The app never shows them an
-- invitation by itself, so invitations cannot be used to pester anyone.
--
-- Older app versions cannot add people once this has run: ship the app straight after.

-- 1. No direct inserts. create_farm() and join_farm() run with the owner's rights.
drop policy if exists "Admins can add farm members" on public.farm_members;
revoke insert on public.farm_members from anon, authenticated;

-- 2. No joining without being asked, and no finding out who has an account.
drop function if exists public.accept_farm_invitations();
drop function if exists public.find_user_by_email(text);

-- 3. The code is the first 8 characters of the invitation's id, so the database
--    chooses the id, and the date, not the person who invites.
revoke insert on public.farm_invitations from authenticated;
grant insert (farm_id, email, invited_by) on public.farm_invitations to authenticated;

-- 4. Makes the caller a member of the farm whose invitation has this code, and that
--    farm their active one. The invitation must be for the caller's own confirmed
--    email address, at most 30 days old, and made by someone who still runs the farm
--    (so a removed admin cannot come back with one they saved).
create or replace function public.join_farm(invitation_code text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    me uuid := auth.uid();
    inv record;
begin
    select i.id, i.farm_id into inv
      from public.farm_invitations i
      join auth.users u on i.email = lower(btrim(u.email))
     where u.id = me and u.email_confirmed_at is not null
       and left(i.id::text, 8) = lower(btrim(invitation_code))
       and i.created_at > now() - interval '30 days'
       and (exists (select 1 from public.farm_members m
                     where m.farm_id = i.farm_id and m.user_id = i.invited_by and m.role in ('owner', 'admin'))
            or exists (select 1 from public.profiles p where p.id = i.invited_by and p.global_role = 'superadmin'))
     limit 1;
    if not found then
        raise exception 'No invitation with this code was found for your email address';
    end if;

    insert into public.farm_members (farm_id, user_id, role) values (inv.farm_id, me, 'member')
        on conflict (farm_id, user_id) do nothing;
    delete from public.farm_invitations where id = inv.id;
    update public.profiles set active_farm_id = inv.farm_id where id = me;
end;
$$;

revoke all on function public.join_farm(text) from public, anon;
grant execute on function public.join_farm(text) to authenticated;

notify pgrst, 'reload schema';
