import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase'

function client() {
    if (!isSupabaseConfigured) throw new Error('Supabase não configurado.')
    return getSupabaseClient()
}

export async function listPendingInvites(organizationId) {
    if (!organizationId) throw new Error('Organização não encontrada.')
    const { data, error } = await client()
        .from('organization_invites')
        .select('id, email, role, expires_at, created_at')
        .eq('organization_id', organizationId)
        .is('accepted_at', null)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
    if (error) throw error
    return data || []
}

export async function createInvite(email, role, expiresInDays = 7) {
    const { data, error } = await client().rpc('create_invite', {
        p_email: email,
        p_role: role,
        p_expires_in_days: expiresInDays,
    })
    if (error) throw error
    if (!data?.token) throw new Error('Não foi possível gerar o link do convite.')
    return data
}

export async function revokeInvite(inviteId) {
    const { error } = await client().rpc('revoke_invite', { p_invite_id: inviteId })
    if (error) throw error
}

export async function removeMember(userId) {
    const { error } = await client().rpc('remove_member', { p_user_id: userId })
    if (error) throw error
}
