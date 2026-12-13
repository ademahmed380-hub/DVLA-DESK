-- Migration 0008: Simplify the registration customer service department label
-- to Reception while preserving its ID and all staff assignments.

update public.departments
set code = 'RECP',
    name = 'Reception',
    description = 'Registration reception and customer service'
where code = 'REGC';
