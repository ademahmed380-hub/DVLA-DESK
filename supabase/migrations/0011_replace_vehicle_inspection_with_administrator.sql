-- Migration 0011: Replace Vehicle Inspection with Administrator in the
-- operational department list. Existing staff links retain their department
-- row ID and therefore remain attached to the renamed department.

update public.departments
set code = 'ADMIN',
    name = 'Administrator',
    description = 'Centre administration and staff management'
where code = 'INSP' or name = 'Vehicle Inspection';
