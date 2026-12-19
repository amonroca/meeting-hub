import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase'

/**
 * Retorna as preferências de geração de atas da organização.
 * @param {string} organizationId
 */
export async function getOrganizationSettings(organizationId) {
    if (!isSupabaseConfigured || !organizationId) return null

    const client = getSupabaseClient()
    const { data, error } = await client
        .from('organization_settings')
        .select('minutes_prompt')
        .eq('organization_id', organizationId)
        .maybeSingle()

    if (error) throw error
    return data
}

/**
 * Salva as preferências de geração de atas da organização.
 * @param {string} organizationId
 * @param {{ minutesPrompt?: string }} settings
 */
export async function saveOrganizationSettings(organizationId, { minutesPrompt }) {
    if (!isSupabaseConfigured || !organizationId) {
        throw new Error('Supabase não configurado.')
    }

    const client = getSupabaseClient()
    const { error } = await client
        .from('organization_settings')
        .upsert(
            {
                organization_id: organizationId,
                ...(minutesPrompt !== undefined ? { minutes_prompt: minutesPrompt || null } : {}),
            },
            { onConflict: 'organization_id' },
        )

    if (error) throw error
}
