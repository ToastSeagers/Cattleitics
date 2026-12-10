-- Structured facts for a history entry (weight in kg, medicine and withdrawal days, calving facts, paddock ids of a move).
alter table public.cattle_history add column if not exists details jsonb;
-- How many days this paddock should rest after grazing (optional).
alter table public.paddocks add column if not exists rest_days integer check (rest_days is null or (rest_days >= 0 and rest_days <= 3650));
