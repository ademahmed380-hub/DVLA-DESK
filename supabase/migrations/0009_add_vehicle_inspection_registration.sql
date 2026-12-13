-- Migration 0009: Add the combined Vehicle Inspection & Registration unit.

insert into public.departments (code, name, description, office_name)
values (
  'VIREG',
  'Vehicle Inspection & Registration',
  'Vehicle inspection and registration services',
  'Dome Ultra DVLA Centre'
)
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  office_name = excluded.office_name;
