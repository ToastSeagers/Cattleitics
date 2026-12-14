-- DATA-02, the small version. Animals are linked by tag text (dam, sire, the
-- animal a task is for). Sires are mostly free text (bulls that are not in the
-- herd), so real id columns do not fit. Instead the database keeps the links
-- right itself: when a tag changes, or an animal is deleted, every reference to
-- it on the same farm follows in the same transaction. A rename is then one
-- plain update, for any member, and can never be left half done.
--
-- security definer: the links must follow even where the person renaming may
-- not edit the other rows. It only ever touches references to the one tag
-- being changed, inside that animal's own farm.

create or replace function public.cascade_cattle_tag()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if coalesce(old.tag_id, '') = '' then
        return coalesce(new, old);
    end if;
    if tg_op = 'UPDATE' then
        -- updated_at moves so a stale copy of a calf cannot be saved over the new link
        update cattle set dam = new.tag_id, updated_at = now() where farm_id = old.farm_id and dam = old.tag_id;
        update cattle set sire = new.tag_id, updated_at = now() where farm_id = old.farm_id and sire = old.tag_id;
        update tasks set cattle_tag = new.tag_id where farm_id = old.farm_id and cattle_tag = old.tag_id;
        return new;
    end if;
    update cattle set dam = '', updated_at = now() where farm_id = old.farm_id and dam = old.tag_id;
    update cattle set sire = '', updated_at = now() where farm_id = old.farm_id and sire = old.tag_id;
    update tasks set cattle_tag = 'All Active' where farm_id = old.farm_id and cattle_tag = old.tag_id;
    return old;
end;
$$;

revoke all on function public.cascade_cattle_tag() from public, anon, authenticated;

drop trigger if exists cascade_cattle_tag_on_rename on public.cattle;
create trigger cascade_cattle_tag_on_rename
    after update of tag_id on public.cattle
    for each row when (old.tag_id is distinct from new.tag_id)
    execute function public.cascade_cattle_tag();

drop trigger if exists cascade_cattle_tag_on_delete on public.cattle;
create trigger cascade_cattle_tag_on_delete
    after delete on public.cattle
    for each row execute function public.cascade_cattle_tag();
