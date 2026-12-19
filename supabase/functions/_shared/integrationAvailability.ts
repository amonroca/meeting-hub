export const integrationUnavailableBody = {
    configured: false,
    error: 'Integração não configurada.',
    items: [],
    lists: [],
    tasks: [],
}

export function integrationUnavailableResponse(request: Request, corsHeaders: Record<string, string>) {
    if (request.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    return new Response(JSON.stringify(integrationUnavailableBody), {
        status: 200,
        headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
        },
    })
}
