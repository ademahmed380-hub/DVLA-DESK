// Supabase Edge Function: admin-manage-staff
// Deploy with: supabase functions deploy admin-manage-staff
// Requires server-side environment secrets:
//   SUPABASE_URL
//   SUPABASE_ANON_KEY
//   SUPABASE_SERVICE_ROLE_KEY (NEVER exposed to browser/frontend)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const PILOT_STAFF_LIMIT = 12;
const ALLOWED_ROLES = new Set(['administrator', 'staff', 'verifier']);
const ALLOWED_PRESENCES = new Set(['Online', 'Busy', 'Away', 'Offline']);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function defaultJobTitleForRole(role: string): string {
  if (role === 'administrator') return 'Centre Administrator';
  if (role === 'verifier') return 'Verifier';
  return 'Desk Officer';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: 'Server environment is missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY.' },
      500
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing bearer authorization header.' }, 401);
  }

  // Verify caller JWT using user-scoped client
  const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user: callerAuthUser },
    error: callerAuthError,
  } = await callerClient.auth.getUser();

  if (callerAuthError || !callerAuthUser) {
    return jsonResponse({ error: 'Invalid or expired authentication session.' }, 401);
  }

  // Verify the caller's staff profile through their own authenticated session.
  // This uses the same RLS-protected access path the app used to load the
  // signed-in profile, while privileged staff management stays below on the
  // server-only admin client.
  const { data: callerStaff, error: callerStaffError } = await callerClient
    .from('staff')
    .select('id, full_name, role, account_status')
    .eq('id', callerAuthUser.id)
    .single();

  if (callerStaffError || !callerStaff) {
    return jsonResponse(
      {
        error: callerStaffError
          ? `Unable to verify staff profile: ${callerStaffError.message}`
          : 'Staff profile not found for authenticated user.',
      },
      403
    );
  }

  // Admin service client strictly server-side inside Edge Function
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (callerStaff.account_status !== 'Active' || callerStaff.role !== 'administrator') {
    return jsonResponse(
      { error: 'Permission denied: active administrator privileges are required.' },
      403
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request payload.' }, 400);
  }

  const action = String(payload.action ?? '');

  if (action === 'create_staff') {
    const fullName = String(payload.fullName ?? '').trim();
    const username = String(payload.username ?? '').trim().toLowerCase();
    const email = String(payload.email ?? '').trim().toLowerCase();
    const role = String(payload.role ?? 'staff').trim().toLowerCase();
    const jobTitle = String(payload.jobTitle ?? '').trim() || defaultJobTitleForRole(role);
    const departmentId = String(payload.departmentId ?? '').trim();
    const extension = String(payload.extension ?? '115').trim() || '115';
    const presence = ALLOWED_PRESENCES.has(String(payload.presence ?? 'Offline'))
      ? String(payload.presence)
      : 'Offline';
    const initialPassword =
      typeof payload.initialPassword === 'string' ? payload.initialPassword.trim() : '';

    if (!fullName || !username || !email || !departmentId) {
      return jsonResponse(
        { error: 'Full name, username, email address, and department are required.' },
        400
      );
    }

    if (!ALLOWED_ROLES.has(role)) {
      return jsonResponse({ error: 'Invalid role. Must be administrator, staff, or verifier.' }, 400);
    }

    if (initialPassword && initialPassword.length < 8) {
      return jsonResponse({ error: 'Initial password must be at least 8 characters long.' }, 400);
    }

    const { count, error: countError } = await adminClient
      .from('staff')
      .select('id', { count: 'exact', head: true });

    if (countError) {
      return jsonResponse({ error: countError.message }, 500);
    }
    if ((count ?? 0) >= PILOT_STAFF_LIMIT) {
      return jsonResponse(
        {
          error: `Pilot capacity limit reached (${PILOT_STAFF_LIMIT} of ${PILOT_STAFF_LIMIT} staff accounts).`,
        },
        400
      );
    }

    const { data: existingDup } = await adminClient
      .from('staff')
      .select('id')
      .or(`email.eq.${email},username.eq.${username}`)
      .limit(1);

    if (existingDup && existingDup.length > 0) {
      return jsonResponse(
        { error: 'A staff account with that email or username already exists.' },
        409
      );
    }

    // Create Auth user either with admin-provided initial password or invitation email
    let createdUserId = '';
    if (initialPassword) {
      const { data: authCreated, error: authCreateError } = await adminClient.auth.admin.createUser({
        email,
        password: initialPassword,
        email_confirm: true,
        user_metadata: { full_name: fullName, username },
      });
      if (authCreateError || !authCreated.user) {
        return jsonResponse(
          { error: authCreateError?.message ?? 'Failed to create Supabase Auth user.' },
          400
        );
      }
      createdUserId = authCreated.user.id;
    } else {
      const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
        email,
        { data: { full_name: fullName, username } }
      );
      if (inviteError || !invited.user) {
        return jsonResponse(
          { error: inviteError?.message ?? 'Failed to invite staff member via Supabase Auth.' },
          400
        );
      }
      createdUserId = invited.user.id;
    }

    const { data: insertedStaff, error: insertStaffError } = await adminClient
      .from('staff')
      .insert({
        id: createdUserId,
        full_name: fullName,
        username,
        email,
        department_id: departmentId,
        role,
        job_title: jobTitle,
        account_status: 'Active',
        presence,
        extension,
        avatar_color: '#0C2340',
      })
      .select('*')
      .single();

    if (insertStaffError) {
      // Roll back Auth user if staff profile insertion fails
      await adminClient.auth.admin.deleteUser(createdUserId);
      return jsonResponse({ error: insertStaffError.message }, 400);
    }

    await adminClient.from('notification_preferences').upsert({
      staff_id: createdUserId,
      in_app_enabled: true,
      sound_alerts_enabled: true,
      incoming_call_alerts_enabled: true,
      browser_notifications_enabled: false,
    });

    await adminClient.from('audit_logs').insert({
      actor_id: callerStaff.id,
      action: 'Staff Added',
      entity_type: 'staff',
      entity_id: createdUserId,
      target_ref: username,
      details: {
        full_name: fullName,
        email,
        role,
        job_title: jobTitle,
        department_id: departmentId,
      },
    });

    return jsonResponse({ ok: true, staff: insertedStaff, invited: !initialPassword });
  }

  if (action === 'update_staff') {
    const targetId = String(payload.targetId ?? '').trim();
    if (!targetId) {
      return jsonResponse({ error: 'targetId is required.' }, 400);
    }

    const { data: target, error: targetErr } = await adminClient
      .from('staff')
      .select('*')
      .eq('id', targetId)
      .single();

    if (targetErr || !target) {
      return jsonResponse({ error: 'Target staff member not found.' }, 404);
    }

    const fullName =
      payload.fullName !== undefined ? String(payload.fullName).trim() : target.full_name;
    const username =
      payload.username !== undefined
        ? String(payload.username).trim().toLowerCase()
        : target.username;
    const email =
      payload.email !== undefined ? String(payload.email).trim().toLowerCase() : target.email;
    const role =
      payload.role !== undefined ? String(payload.role).trim().toLowerCase() : target.role;
    const jobTitle =
      payload.jobTitle !== undefined
        ? String(payload.jobTitle).trim() || defaultJobTitleForRole(role)
        : payload.role !== undefined
          ? defaultJobTitleForRole(role)
          : target.job_title;
    const departmentId =
      payload.departmentId !== undefined
        ? String(payload.departmentId).trim()
        : target.department_id;
    const extension =
      payload.extension !== undefined ? String(payload.extension).trim() : target.extension;
    const presence =
      payload.presence !== undefined && ALLOWED_PRESENCES.has(String(payload.presence))
        ? String(payload.presence)
        : target.presence;

    if (!fullName || !username || !email || !departmentId) {
      return jsonResponse(
        { error: 'Full name, username, email, and department cannot be empty.' },
        400
      );
    }

    if (!ALLOWED_ROLES.has(role)) {
      return jsonResponse({ error: 'Invalid role. Must be administrator, staff, or verifier.' }, 400);
    }

    if (target.id === callerStaff.id && role !== 'administrator') {
      return jsonResponse(
        { error: 'You cannot remove administrator privileges from your own signed-in account.' },
        400
      );
    }

    if (email !== target.email) {
      const { error: authEmailErr } = await adminClient.auth.admin.updateUserById(targetId, {
        email,
        email_confirm: true,
      });
      if (authEmailErr) {
        return jsonResponse({ error: authEmailErr.message }, 400);
      }
    }

    const { data: updatedStaff, error: updateErr } = await adminClient
      .from('staff')
      .update({
        full_name: fullName,
        username,
        email,
        role,
        job_title: jobTitle,
        department_id: departmentId,
        extension,
        presence,
      })
      .eq('id', targetId)
      .select('*')
      .single();

    if (updateErr) {
      return jsonResponse({ error: updateErr.message }, 400);
    }

    if (role !== target.role) {
      await adminClient.from('audit_logs').insert({
        actor_id: callerStaff.id,
        action: 'Role Changed',
        entity_type: 'staff',
        entity_id: targetId,
        target_ref: username,
        details: { previous_role: target.role, new_role: role, full_name: fullName },
      });
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerStaff.id,
      action: 'Staff Updated',
      entity_type: 'staff',
      entity_id: targetId,
      target_ref: username,
      details: { full_name: fullName, email, department_id: departmentId, role, extension },
    });

    return jsonResponse({ ok: true, staff: updatedStaff });
  }

  if (action === 'toggle_status') {
    const targetId = String(payload.targetId ?? '').trim();
    if (!targetId) {
      return jsonResponse({ error: 'targetId is required.' }, 400);
    }
    if (targetId === callerStaff.id) {
      return jsonResponse(
        { error: 'You cannot suspend your own signed-in administrator account.' },
        400
      );
    }

    const { data: target, error: targetErr } = await adminClient
      .from('staff')
      .select('*')
      .eq('id', targetId)
      .single();

    if (targetErr || !target) {
      return jsonResponse({ error: 'Target staff member not found.' }, 404);
    }

    const nextStatus = target.account_status === 'Active' ? 'Suspended' : 'Active';
    const nextPresence = nextStatus === 'Suspended' ? 'Offline' : 'Online';

    const { error: banError } = await adminClient.auth.admin.updateUserById(targetId, {
      ban_duration: nextStatus === 'Suspended' ? '876000h' : 'none',
    });
    if (banError) {
      return jsonResponse({ error: banError.message }, 400);
    }

    const { data: updatedStaff, error: statusErr } = await adminClient
      .from('staff')
      .update({
        account_status: nextStatus,
        presence: nextPresence,
      })
      .eq('id', targetId)
      .select('*')
      .single();

    if (statusErr) {
      return jsonResponse({ error: statusErr.message }, 400);
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerStaff.id,
      action: 'Account Status Changed',
      entity_type: 'staff',
      entity_id: targetId,
      target_ref: target.username ?? target.email,
      details: { previous_status: target.account_status, new_status: nextStatus, full_name: target.full_name },
    });

    return jsonResponse({ ok: true, staff: updatedStaff });
  }

  if (action === 'send_password_reset') {
    const targetId = String(payload.targetId ?? '').trim();
    if (!targetId) {
      return jsonResponse({ error: 'targetId is required.' }, 400);
    }

    const { data: target, error: targetErr } = await adminClient
      .from('staff')
      .select('id, email, username, full_name')
      .eq('id', targetId)
      .single();

    if (targetErr || !target) {
      return jsonResponse({ error: 'Target staff member not found.' }, 404);
    }

    const { error: resetErr } = await adminClient.auth.resetPasswordForEmail(target.email);
    if (resetErr) {
      return jsonResponse({ error: resetErr.message }, 400);
    }

    await adminClient.from('audit_logs').insert({
      actor_id: callerStaff.id,
      action: 'Staff Updated',
      entity_type: 'staff',
      entity_id: targetId,
      target_ref: target.username ?? target.email,
      details: { event: 'password_reset_dispatched', email: target.email },
    });

    return jsonResponse({ ok: true, email: target.email });
  }

  return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
});
