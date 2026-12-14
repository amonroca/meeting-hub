import { createClient } from 'npm:@supabase/supabase-js@2'
import { checkSharedSecret, resolveAuth, type AuthResult } from './resolveAuth.ts'

export { checkSharedSecret }

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function authErrorResponse(status: number, error: string): Response {
    return new Response(JSON.stringify({ error }), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

/**
 * Autentica a requisição. A organização retornada vem sempre de user_profiles.organization_id;
 * um organizationId divergente no corpo resulta em 403.
 * Chamadas internas com a service_role key (comparada ao valor do ambiente) são aceitas como
 * credencial de serviço; nesse caso organizationId vem do corpo (origem confiável).
 */
export async function authenticate(request: Request, bodyOrganizationId?: string | null): Promise<AuthResult> {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!supabaseUrl || !serviceKey || !anonKey) {
        return { ok: false, status: 401, error: 'Autenticação indisponível.' }
    }

    const authorization = request.headers.get('Authorization')
    const admin = createClient(supabaseUrl, serviceKey)

    return resolveAuth(authorization, bodyOrganizationId, {
        serviceRoleKey: serviceKey,
        getUser: async (jwt) => {
            const userClient = createClient(supabaseUrl, anonKey, {
                global: { headers: { Authorization: 'Bearer ' + jwt } },
            })
            const { data, error } = await userClient.auth.getUser(jwt)
            return error || !data?.user ? null : { id: data.user.id }
        },
        getProfile: async (userId) => {
            const { data } = await admin
                .from('user_profiles')
                .select('organization_id, role, is_active')
                .eq('id', userId)
                .maybeSingle()
            return data ?? null
        },
    })
}
