-- Invitations for people who do not have an account yet.
-- An owner or admin saves an email address against the farm. When someone
-- signs in with that address, confirmed, accept_farm_invitations() makes them
-- a member. Invitations are for the role 'member' only: owners and admins are
-- appointed by an owner after the person has joined.

create table if not exists public.farm_invitations (
    id uuid primary key default gen_random_uuid(),
    farm_id uuid not null references public.farms(id) on delete cascade,
    email text not null check (email = lower(btrim(email)) and email like '%_@_%' and length(email) <= 254),
    role text not null default 'member' check (role = 'member'),
    invited_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    unique (farm_id, email)
);
create index if not exists farm_invitations_email_idx on public.farm_invitations (email);

alter table public.farm_invitations enable row level security;

drop policy if exists "Farm admins can view invitations" on public.farm_invitations;
create policy "Farm admins can view invitations" on public.farm_invitations
    for select to authenticated using (public.user_is_farm_admin(farm_id));

drop policy if exists "Farm admins can add invitations" on public.farm_invitations;
create policy "Farm admins can add invitations" on public.farm_invitations
    for insert to authenticated with check (public.user_is_farm_admin(farm_id) and invited_by = (select auth.uid()));

drop policy if exists "Farm admins can cancel invitations" on public.farm_invitations;
create policy "Farm admins can cancel invitations" on public.farm_invitations
    for delete to authenticated using (public.user_is_farm_admin(farm_id));

revoke all on public.farm_invitations from anon;
grant select, insert, delete on public.farm_invitations to authenticated;

-- Called by the app after sign-in. Turns every invitation for the caller's own
-- confirmed email address into a membership and returns how many farms were joined.
create or replace function public.accept_farm_invitations()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    me uuid := auth.uid();
    my_email text;
    confirmed timestamptz;
    inv record;
    joined integer := 0;
    first_farm uuid;
begin
    if me is null then return 0; end if;
    select lower(btrim(email)), email_confirmed_at into my_email, confirmed from auth.users where id = me;
    if my_email is null or confirmed is null then return 0; end if;

    for inv in select id, farm_id from public.farm_invitations where email = my_email order by created_at loop
        if not exists (select 1 from public.farm_members where farm_id = inv.farm_id and user_id = me) then
            insert into public.farm_members (farm_id, user_id, role) values (inv.farm_id, me, 'member');
            joined := joined + 1;
            first_farm := coalesce(first_farm, inv.farm_id);
        end if;
        delete from public.farm_invitations where id = inv.id;
    end loop;

    -- Someone with no farm yet lands in the first farm they were invited to.
    if first_farm is not null then
        update public.profiles set active_farm_id = first_farm where id = me and active_farm_id is null;
    end if;
    return joined;
end;
$$;

revoke all on function public.accept_farm_invitations() from public, anon;
grant execute on function public.accept_farm_invitations() to authenticated;
