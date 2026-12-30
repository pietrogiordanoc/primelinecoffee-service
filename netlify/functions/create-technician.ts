import {externalEmailPermission, normalizedStaffEmail, isCorporateStaffEmail, isExternalStaffEmail} from '../../src/utils/staffEmailPermission';
import { requireStaff, AccessError, accessResponse, checkRequestedRole, requireManageTarget, resolveTechnician } from './_shared/staff-authorization';
import { Handler, HandlerEvent } from '@netlify/functions';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY!;

const handler: Handler = async (event: HandlerEvent) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  try {
    const actor = await requireStaff(event, ['super_admin','admin']);
    const { full_name, email: suppliedEmail, phone, role, specialization, certifications, allow_external_email_login } = JSON.parse(
      event.body || '{}'
    );

    const email=normalizedStaffEmail(suppliedEmail);
    if (typeof full_name!=='string' || full_name.trim().length<2 || (!isCorporateStaffEmail(email)&&!isExternalStaffEmail(email))) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Valid full_name and email are required' }),
      };
    }

    // Create an email-only Auth user. The existing sign-in flow verifies possession of the email with a code. Legacy clients may supply a password, but it is never used.
    checkRequestedRole(actor, role || 'technician');
    let externalPermission:boolean;
    try{externalPermission=externalEmailPermission(email,allow_external_email_login);}
    catch{throw new AccessError(400,'Invalid external email permission');}
    const createUserResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
        'apikey': SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({
        email,
        email_confirm: true, // Auto-confirm email
        user_metadata: {
          full_name,
          role: role || 'technician',
          phone: phone || null
        },
      }),
    });

    const createUserData = await createUserResponse.json();

    if (!createUserResponse.ok) {
      throw new Error(createUserData.msg || createUserData.message || 'Failed to create user');
    }

    const userId = createUserData.id;
    if (!userId) throw new Error('No user ID returned');

    // Wait for trigger to create users record
    await new Promise(resolve => setTimeout(resolve, 500));

    // Update role to technician in public.users (trigger creates it)
    const updateUserResponse = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
        'apikey': SERVICE_ROLE_KEY,
        'Prefer': 'return=minimal',
      },
      body: JSON.stringify({
        role: role || 'technician',
        is_active: true,
        allow_external_email_login:externalPermission,
        full_name,
        phone: phone || null
      }),
    });

    if (!updateUserResponse.ok) {
      throw new Error('Failed to activate staff member');
    }

    // Insert into technicians table ONLY if role is technician
    if (role === 'technician' || !role) {
      const techResponse = await fetch(`${SUPABASE_URL}/rest/v1/technicians`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
          'apikey': SERVICE_ROLE_KEY,
          'Prefer': 'return=minimal',
        },
        body: JSON.stringify({
          user_id: userId,
          specialization: specialization || null,
          certifications: certifications || null,
          is_active: true
        }),
      });

      if (!techResponse.ok) {
        const errorData = await techResponse.text();
        console.error('Failed to create technician:', errorData);
        throw new Error('Failed to create technician record');
      }
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ success: true, userId }),
    };
  } catch (error: any) {
    if(error instanceof AccessError) return accessResponse(error);
    console.error('Error creating technician:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message || 'Error creating technician' }),
    };
  }
};

export { handler };
