import { checkSharedSecret } from '../_shared/resolveAuth.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

Deno.serve((request: Request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (!checkSharedSecret(request.headers.get('x-cron-secret'), Deno.env.get('CRON_SECRET'))) {
        return jsonResponse({ error: 'Não autorizado.' }, 401)
    }

    return jsonResponse({
        configured: false,
        processed: 0,
        message: 'Google Calendar não configurado. Lembretes de calendário ignorados.',
    })
})
