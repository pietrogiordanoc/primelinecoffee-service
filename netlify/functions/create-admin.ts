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
    const actor = await requireStaff(event, ['super_admin']);
    const { full_name, email, password, phone } = JSON.parse(event.body || '{}');

    if (!full_name || !email || !password) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Missing required fields' }),
      };
    }

    const createResponse = await fetch(SUPABASE_URL+'/auth/v1/admin/users', {
      method:'POST', headers:{'Content-Type':'application/json',apikey:SERVICE_ROLE_KEY,Authorization:'Bearer '+SERVICE_ROLE_KEY},
      body:JSON.stringify({email,password,email_confirm:true,user_metadata:{full_name,phone:phone||null}})
    });
    if(!createResponse.ok) throw new Error('Failed to create admin account');
    const {id:userId}=await createResponse.json();
    if(!userId) throw new Error('No user ID returned');
    // Update role to admin in public.users (trigger should have created it as technician)
    const activated = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${userId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
        'apikey': SERVICE_ROLE_KEY,
        'Prefer': 'return=minimal',
      },
      body: JSON.stringify({
        role: 'admin', is_active: true, phone:phone||null
      }),
    });

    if(!activated.ok) throw new Error('Failed to activate admin account');
    return {
      statusCode: 200,
      body: JSON.stringify({ 
        success: true,
        message: 'Admin created successfully'
      }),
    };
  } catch (error: any) {
    if(error instanceof AccessError) return accessResponse(error);
    console.error('Error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message || 'Internal error' }),
    };
  }
};

export { handler };
