-- A member may edit the herd but not delete it. These were ways round that.
-- The app does none of this, so every app version keeps working.

-- 1. Records cannot be moved. A member could give animals, paddocks, tasks or
--    settings to a farm of their own. cattle.id is fixed too: swapping the ids of
--    two animals would swap their history.
create or replace function public.refuse_row_move()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if auth.uid() is null then
        return new;  -- SQL Editor or service role
    end if;
    raise exception 'A record cannot be moved to another farm';
end;
$$;
revoke all on function public.refuse_row_move() from public, anon, authenticated;

drop trigger if exists refuse_row_move on public.cattle;
create trigger refuse_row_move before update on public.cattle
    for each row when ((old.id, old.farm_id) is distinct from (new.id, new.farm_id))
    execute function public.refuse_row_move();
drop trigger if exists refuse_row_move on public.paddocks;
create trigger refuse_row_move before update on public.paddocks
    for each row when (old.farm_id is distinct from new.farm_id)
    execute function public.refuse_row_move();
drop trigger if exists refuse_row_move on public.tasks;
create trigger refuse_row_move before update on public.tasks
    for each row when (old.farm_id is distinct from new.farm_id)
    execute function public.refuse_row_move();
drop trigger if exists refuse_row_move on public.settings;
create trigger refuse_row_move before update on public.settings
    for each row when (old.farm_id is distinct from new.farm_id)
    execute function public.refuse_row_move();

-- 2. History is only added to, or deleted by an owner or admin, never rewritten.
--    (The app's upserts are "on conflict do nothing", which needs no update right.)
drop policy if exists "Farm members can update history" on public.cattle_history;
revoke update on public.cattle_history from anon, authenticated;

-- 3. Deleting a person's account no longer deletes the records that carry their
--    old, unused user_id.
alter table public.cattle drop constraint if exists cattle_user_id_fkey,
    add constraint cattle_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;
alter table public.cattle_history drop constraint if exists cattle_history_user_id_fkey,
    add constraint cattle_history_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;
alter table public.paddocks drop constraint if exists paddocks_user_id_fkey,
    add constraint paddocks_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;
alter table public.tasks drop constraint if exists tasks_user_id_fkey,
    add constraint tasks_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;
alter table public.settings drop constraint if exists settings_user_id_fkey,
    add constraint settings_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

-- 4. On a farm, only the name and the location can be changed. created_by counts
--    towards the limit of 5 farms.
revoke update on public.farms from anon, authenticated;
grant update (name, location) on public.farms to authenticated;

-- 5. An impossible withdrawal period stopped the app from opening for the whole farm.
alter table public.cattle_history drop constraint if exists cattle_history_withdrawal_check,
    add constraint cattle_history_withdrawal_check check (
        case when details is null or jsonb_typeof(details) <> 'object' or jsonb_typeof(coalesce(details->'withdrawalDays', 'null')) = 'null' then true
             when jsonb_typeof(details->'withdrawalDays') <> 'number' then false
             else (details->>'withdrawalDays')::numeric between 0 and 3650 end
    );

notify pgrst, 'reload schema';
