-- Migration 0007: Replace the original pilot department names with the centre's
-- operational units. Existing department IDs are retained so staff profiles
-- and related records keep their foreign-key relationships.

update public.departments
set code = 'HR',
    name = 'Human Resource',
    description = 'Human resource and staff administration'
where code = 'CAD';

update public.departments
set code = 'REGC',
    name = 'Registration Customer Service / Reception',
    description = 'Registration reception and customer service'
where code = 'VREG';

update public.departments
set code = 'INSP',
    name = 'Vehicle Inspection',
    description = 'Vehicle inspection and technical checks'
where code = 'TECH';

update public.departments
set code = 'LICR',
    name = 'Licensing & Records',
    description = 'Licensing services and records management'
where code = 'LICR';

update public.departments
set code = 'ROAD',
    name = 'Roadworthiness Unit',
    description = 'Roadworthiness inspection and certification'
where code = 'COMP';

update public.departments
set code = 'FIN',
    name = 'Finance & Accounts',
    description = 'Finance, payments, and accounts'
where code = 'REVA';

insert into public.departments (code, name, description, office_name)
values
  ('BIO', 'Biometric Capture Unit', 'Biometric enrolment and capture', 'Dome Ultra DVLA Centre'),
  ('PEXT', 'Physical Examination & Eye Test', 'Physical examination and eye testing', 'Dome Ultra DVLA Centre')
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  office_name = excluded.office_name;
