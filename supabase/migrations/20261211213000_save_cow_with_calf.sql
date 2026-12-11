-- A calving changes the cow and adds her calf. This function does both, and
-- their history, in one transaction: either all of it is saved or none of it.
-- It runs with the caller's own rights (security invoker), so the row-level
-- security rules on cattle and cattle_history apply exactly as for normal saves.
--
--   p_dam        the cow's row as the app sends it (snake_case column names)
--   p_dam_stamp  the cow's updated_at as the app last read it (optimistic check)
--   p_calf       the calf's row; its tag must not exist yet on this farm
--   *_history    arrays of { id (uuid), date, type, description, performer, details }
--
-- Errors: 'CONFLICT' if the cow changed or is gone; a unique violation (23505)
-- if the calf's tag is already in use.

create or replace function public.save_cow_with_calf(
    p_farm_id uuid, p_dam jsonb, p_dam_stamp timestamptz, p_dam_history jsonb, p_calf jsonb, p_calf_history jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    d public.cattle := jsonb_populate_record(null::public.cattle, p_dam);
    c public.cattle := jsonb_populate_record(null::public.cattle, p_calf);
    dam_id uuid;
    calf_id uuid;
    stamp timestamptz := date_trunc('milliseconds', clock_timestamp());
begin
    if p_farm_id is null or d.tag_id is null or c.tag_id is null or d.tag_id = c.tag_id then
        raise exception 'A farm, a cow and a different calf tag are needed.';
    end if;

    update public.cattle set
        name = d.name, breed = d.breed, gender = d.gender, dob = d.dob, status = d.status,
        pregnant = d.pregnant, expected_calving_date = d.expected_calving_date,
        insemination_method = d.insemination_method, dam = d.dam, sire = d.sire, pasture = d.pasture,
        purchase_price = d.purchase_price, purchase_date = d.purchase_date, supplier = d.supplier,
        sale_price = d.sale_price, sale_date = d.sale_date, buyer = d.buyer, image = d.image,
        updated_at = stamp
    where farm_id = p_farm_id and tag_id = d.tag_id and updated_at = p_dam_stamp
    returning id into dam_id;
    if dam_id is null then
        raise exception 'CONFLICT';
    end if;

    insert into public.cattle (
        farm_id, tag_id, name, breed, gender, dob, status, pregnant, expected_calving_date,
        insemination_method, dam, sire, pasture, purchase_price, purchase_date, supplier,
        sale_price, sale_date, buyer, image, updated_at
    ) values (
        p_farm_id, c.tag_id, c.name, c.breed, c.gender, c.dob, c.status, coalesce(c.pregnant, false), c.expected_calving_date,
        c.insemination_method, c.dam, c.sire, c.pasture, c.purchase_price, c.purchase_date, c.supplier,
        c.sale_price, c.sale_date, c.buyer, c.image, stamp
    ) returning id into calf_id;

    insert into public.cattle_history (id, farm_id, cattle_id, date, type, description, performer, details)
    select (h->>'id')::uuid, p_farm_id, dam_id, h->>'date', h->>'type', h->>'description', h->>'performer', nullif(h->'details', 'null'::jsonb)
    from jsonb_array_elements(coalesce(p_dam_history, '[]'::jsonb)) h
    on conflict (id) do nothing;

    insert into public.cattle_history (id, farm_id, cattle_id, date, type, description, performer, details)
    select (h->>'id')::uuid, p_farm_id, calf_id, h->>'date', h->>'type', h->>'description', h->>'performer', nullif(h->'details', 'null'::jsonb)
    from jsonb_array_elements(coalesce(p_calf_history, '[]'::jsonb)) h
    on conflict (id) do nothing;

    return jsonb_build_object('updated_at', stamp);
end;
$$;

revoke all on function public.save_cow_with_calf(uuid, jsonb, timestamptz, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_cow_with_calf(uuid, jsonb, timestamptz, jsonb, jsonb, jsonb) to authenticated;
