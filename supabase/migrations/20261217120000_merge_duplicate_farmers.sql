-- Merge duplicate farmer rows created when swine were saved without a contact number
-- (every head became its own farmer, e.g. one raiser listed 21 times as "1 swine").
--
-- Same person = same normalised name (case, punctuation and spacing ignored) in the same
-- barangay. Two different contact numbers under one name stay separate people; rows without a
-- number join the farmer when that name has at most one number. The kept row prefers a contact
-- number, then the oldest. Every merged row is copied to farmer_merge_backup_20261217 first.

create table if not exists public.farmer_merge_backup_20261217 as
  select f.*, null::uuid as merged_into from public.farmers f where false;
alter table public.farmer_merge_backup_20261217 enable row level security;
revoke all on public.farmer_merge_backup_20261217 from anon, authenticated;

create temporary table farmer_merge_map on commit drop as
with f as (
  select id, barangay_id, created_at,
         btrim(regexp_replace(lower(concat_ws(' ', first_name, middle_name, last_name, suffix)), '[.,;:''"`()_/\\[:space:]-]+', ' ', 'g')) as norm,
         right(regexp_replace(coalesce(contact_number, ''), '\D', '', 'g'), 10) as contact
  from public.farmers
  where coalesce(is_archived, false) = false
), n as (
  select barangay_id, norm, count(distinct nullif(contact, '')) as n_contacts from f group by 1, 2
), k as (
  select f.*, case when n.n_contacts <= 1 then '' else f.contact end as grp
  from f join n using (barangay_id, norm)
  where f.norm <> ''
), c as (
  select id, first_value(id) over (partition by barangay_id, norm, grp order by (contact = ''), created_at, id) as canonical from k
)
select id as duplicate_id, canonical from c where id <> canonical;

insert into public.farmer_merge_backup_20261217
  select f.*, m.canonical from public.farmers f join farmer_merge_map m on m.duplicate_id = f.id;

update public.swine_records t set farmer_id = m.canonical from farmer_merge_map m where t.farmer_id = m.duplicate_id;
update public.certificates t set farmer_id = m.canonical from farmer_merge_map m where t.farmer_id = m.duplicate_id;
update public.monitoring_records t set farmer_id = m.canonical from farmer_merge_map m where t.farmer_id = m.duplicate_id;
update public.mortality_records t set farmer_id = m.canonical from farmer_merge_map m where t.farmer_id = m.duplicate_id;
update public.swine_movements t set from_farmer_id = m.canonical from farmer_merge_map m where t.from_farmer_id = m.duplicate_id;
update public.swine_movements t set to_farmer_id = m.canonical from farmer_merge_map m where t.to_farmer_id = m.duplicate_id;

-- Keep the best-known details on the kept farmer (fill blanks from its duplicates).
update public.farmers keep set
  contact_number = coalesce(nullif(keep.contact_number, ''), d.contact_number),
  farm_name      = coalesce(nullif(keep.farm_name, ''), d.farm_name),
  farm_address   = coalesce(nullif(keep.farm_address, ''), d.farm_address)
from (
  select merged_into,
         max(nullif(contact_number, '')) as contact_number,
         max(nullif(farm_name, '')) as farm_name,
         max(nullif(farm_address, '')) as farm_address
  from public.farmer_merge_backup_20261217 group by merged_into
) d
where keep.id = d.merged_into
  and (nullif(keep.contact_number, '') is null or nullif(keep.farm_name, '') is null or nullif(keep.farm_address, '') is null);

delete from public.farmers f using farmer_merge_map m where f.id = m.duplicate_id;

