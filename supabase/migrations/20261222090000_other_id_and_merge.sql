-- 1. A second ID for an animal (a birth number or an old tag), so a herd that uses
--    two numbering systems does not end up with the same animal twice.
-- 2. merge_cattle: folds one animal into another in one transaction. The kept animal
--    keeps its tag and its own details, takes what it lacks from the other, and gets
--    the other's history. Dam, sire and task links move to the kept tag before the
--    delete, so the delete trigger (cascade_cattle_tag) has nothing to blank.
--    Owners and admins only, the same as deleting an animal.
--
-- Errors: 'NOT_FOUND' if either animal is gone.

alter table public.cattle add column if not exists other_id text not null default '';

create or replace function public.merge_cattle(p_farm_id uuid, p_keep text, p_drop text, p_performer text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    k public.cattle;
    d public.cattle;
    stamp timestamptz := date_trunc('milliseconds', clock_timestamp());
begin
    if not public.user_is_farm_admin(p_farm_id) then
        raise exception 'Only a farm owner or admin can merge animals.';
    end if;
    select * into k from public.cattle where farm_id = p_farm_id and tag_id = p_keep for update;
    select * into d from public.cattle where farm_id = p_farm_id and tag_id = p_drop for update;
    if k.id is null or d.id is null or k.id = d.id then
        raise exception 'NOT_FOUND';
    end if;

    update public.cattle_history set cattle_id = k.id where cattle_id = d.id;
    insert into public.cattle_history (farm_id, cattle_id, user_id, date, type, description, performer)
    values (p_farm_id, k.id, auth.uid(), to_char(now(), 'YYYY-MM-DD'), 'General',
            'Merged with ' || d.tag_id || case when coalesce(d.name, '') <> '' then ' (' || d.name || ')' else '' end || ', the same animal.',
            coalesce(p_performer, ''));

    update public.cattle set dam = p_keep, updated_at = stamp where farm_id = p_farm_id and dam = p_drop and id <> k.id;
    update public.cattle set sire = p_keep, updated_at = stamp where farm_id = p_farm_id and sire = p_drop and id <> k.id;
    update public.tasks set cattle_tag = p_keep where farm_id = p_farm_id and cattle_tag = p_drop;
    delete from public.cattle where id = d.id;

    update public.cattle set
        name = coalesce(nullif(name, ''), d.name, ''),
        dob = coalesce(nullif(dob, ''), d.dob, ''),
        dam = coalesce(nullif(nullif(dam, ''), p_drop), nullif(d.dam, p_keep), ''),
        sire = coalesce(nullif(nullif(sire, ''), p_drop), nullif(d.sire, p_keep), ''),
        pasture = coalesce(nullif(pasture, ''), d.pasture, ''),
        purchase_date = coalesce(nullif(purchase_date, ''), d.purchase_date, ''),
        purchase_price = coalesce(purchase_price, d.purchase_price),
        supplier = coalesce(nullif(supplier, ''), d.supplier, ''),
        image = coalesce(nullif(image, ''), d.image, ''),
        other_id = case when other_id = '' then d.tag_id else other_id end,
        updated_at = stamp
    where id = k.id;

    return jsonb_build_object('updated_at', stamp,
        'spare_image', case when coalesce(k.image, '') <> '' then coalesce(d.image, '') else '' end);
end;
$$;

revoke all on function public.merge_cattle(uuid, text, text, text) from public, anon;
grant execute on function public.merge_cattle(uuid, text, text, text) to authenticated;
