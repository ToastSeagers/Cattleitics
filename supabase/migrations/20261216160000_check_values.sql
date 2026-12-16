-- DATA-03, the small version: refuse values the app would never send, without
-- changing column types ('' stays allowed for an empty date, so every app
-- version keeps working). A date must also be a real calendar date to be cast.
create or replace function public.is_blank_or_date(v text) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
    if coalesce(v, '') = '' then return true; end if;
    if v !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    perform v::date;
    return true;
exception when others then return false;
end $$;

alter table public.cattle
    drop constraint if exists cattle_values_check,
    add constraint cattle_values_check check (
        gender in ('Cow', 'Bull', 'Heifer', 'Steer', 'Calf')
        and status in ('Active', 'Sold', 'Deceased', 'Missing')
        and coalesce(purchase_price, 0) >= 0 and coalesce(sale_price, 0) >= 0
        and public.is_blank_or_date(dob) and public.is_blank_or_date(purchase_date)
        and public.is_blank_or_date(sale_date) and public.is_blank_or_date(expected_calving_date)
    );
alter table public.cattle_history
    drop constraint if exists cattle_history_date_check,
    add constraint cattle_history_date_check check (public.is_blank_or_date(date));
alter table public.tasks
    drop constraint if exists tasks_status_check,
    add constraint tasks_status_check check (status in ('Pending', 'Urgent', 'Completed'));
