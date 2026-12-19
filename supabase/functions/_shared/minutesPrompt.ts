interface OrganizationSettingsClient {
    from: (table: string) => {
        select: (columns: string) => {
            eq: (column: string, value: string) => {
                maybeSingle: () => Promise<{ data: { minutes_prompt?: string | null } | null }>
            }
        }
    }
}

export async function getOrganizationMinutesPrompt(
    client: OrganizationSettingsClient,
    organizationId: string,
): Promise<string | undefined> {
    const { data } = await client
        .from('organization_settings')
        .select('minutes_prompt')
        .eq('organization_id', organizationId)
        .maybeSingle()

    return data?.minutes_prompt || undefined
}
