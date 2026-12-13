import type { Session } from '@supabase/supabase-js';
import { SUPABASE_CONFIGURED, getSupabaseClient } from '../lib/supabaseClient';
import type { StaffDepartment, StaffMember, StaffPresence } from '../types';
import { formatStaffRoleLabel, normalizeStaffRole } from './permissions';

export interface SupabaseStaffRow {
  id: string;
  full_name: string;
  username: string | null;
  email: string;
  department_id: string;
  role: 'administrator' | 'staff' | 'verifier';
  job_title: string;
  account_status: 'Active' | 'Suspended';
  presence: StaffPresence;
  extension: string;
  avatar_color: string;
  profile_image: string | null;
  created_at: string;
  departments?: {
    id: string;
    name: StaffDepartment;
  } | null;
}

export function mapStaffRowToMember(
  row: SupabaseStaffRow,
  departmentNameFallback?: StaffDepartment
): StaffMember {
  const canonicalRole = normalizeStaffRole(row.role);
  const displayRole = formatStaffRoleLabel(canonicalRole, row.job_title);
  return {
    id: row.id,
    departmentId: row.department_id,
    fullName: row.full_name,
    username: row.username ?? row.email.split('@')[0],
    email: row.email,
    role: displayRole as StaffMember['role'],
    canonicalRole,
    jobTitle: row.job_title,
    department:
      row.departments?.name ?? departmentNameFallback ?? 'Reception',
    presence: row.presence ?? 'Offline',
    accountStatus: row.account_status,
    extension: row.extension ?? '100',
    avatarColor: row.avatar_color ?? '#0C2340',
    avatarUrl: row.profile_image ?? undefined,
    createdAt: row.created_at,
  };
}

export async function fetchStaffMemberByAuthId(authUserId: string): Promise<{
  ok: true;
  member: StaffMember;
} | {
  ok: false;
  error: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase client is not configured.' };
  }

  const { data, error } = await client
    .from('staff')
    .select('*, departments(id, name)')
    .eq('id', authUserId)
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error
        ? `Could not load your staff profile (${error.code ?? 'Supabase error'}): ${error.message}`
        : 'No staff profile was returned for your authenticated account. Confirm the staff record is active and linked to this Supabase user.',
    };
  }

  const row = data as unknown as SupabaseStaffRow;
  if (row.account_status !== 'Active') {
    await client.auth.signOut();
    return {
      ok: false,
      error: 'This staff account is currently suspended by Centre Administration.',
    };
  }

  return { ok: true, member: mapStaffRowToMember(row) };
}

export async function signInWithSupabasePassword(
  emailInput: string,
  password: string
): Promise<
  | { ok: true; session: Session; member: StaffMember }
  | { ok: false; error: string }
> {
  if (!SUPABASE_CONFIGURED) {
    return {
      ok: false,
      error: 'Supabase authentication is not configured in environment variables.',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase client unavailable.' };
  }

  const email = emailInput.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return {
      ok: false,
      error: 'Enter your official staff email address to sign in.',
    };
  }
  if (!password) {
    return { ok: false, error: 'Enter your password.' };
  }

  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.session || !data.user) {
    return {
      ok: false,
      error: error?.message ?? 'Invalid email or password.',
    };
  }

  const profileResult = await fetchStaffMemberByAuthId(data.user.id);
  if (!profileResult.ok) {
    await client.auth.signOut();
    return { ok: false, error: profileResult.error };
  }

  // Mark presence Online upon verified sign-in (best effort within own RLS)
  await client
    .from('staff')
    .update({ presence: 'Online' })
    .eq('id', data.user.id);

  return {
    ok: true,
    session: data.session,
    member: { ...profileResult.member, presence: 'Online' },
  };
}

export async function restoreSupabaseAuthSession(): Promise<{
  session: Session | null;
  member: StaffMember | null;
  error?: string;
}> {
  if (!SUPABASE_CONFIGURED) {
    return { session: null, member: null };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { session: null, member: null };
  }

  const {
    data: { session },
    error,
  } = await client.auth.getSession();

  if (error || !session?.user) {
    return { session: null, member: null, error: error?.message };
  }

  const profileResult = await fetchStaffMemberByAuthId(session.user.id);
  if (!profileResult.ok) {
    return { session: null, member: null, error: profileResult.error };
  }

  return { session, member: profileResult.member };
}

export async function signOutFromSupabase(currentStaffId?: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  if (currentStaffId) {
    await client
      .from('staff')
      .update({ presence: 'Offline' })
      .eq('id', currentStaffId);
  }
  await client.auth.signOut();
}

export async function sendSupabasePasswordResetEmail(
  emailInput: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase client is not configured.' };
  }
  const email = emailInput.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { ok: false, error: 'Enter a valid staff email address to receive a reset link.' };
  }
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
