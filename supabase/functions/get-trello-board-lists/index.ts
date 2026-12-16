import { createClient } from 'npm:@supabase/supabase-js@2'
import { authenticate } from '../_shared/auth.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

Deno.serve(async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !supabaseServiceKey) {
        return jsonResponse({ error: 'Variáveis de ambiente do Supabase não configuradas.' }, 500)
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    let payload: { organizationId: string; cardId: string }
    const rawBody = await request.json().catch(() => null)
    const auth = await authenticate(request, rawBody?.organizationId)
    if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status)
    if (!rawBody || typeof rawBody !== 'object') {
        return jsonResponse({ error: 'Body inválido.' }, 400)
    }
    payload = rawBody

    const { organizationId: _bodyOrganizationId, cardId } = payload
    // A organização vem sempre do usuário autenticado, nunca do corpo
    const organizationId = auth.organizationId
    if (!organizationId || !cardId) {
        return jsonResponse({ error: 'organizationId e cardId são obrigatórios.' }, 400)
    }

    const { data: orgSettings } = await supabase
        .from('organization_secrets')
        .select('trello_api_key, trello_token')
        .eq('organization_id', organizationId)
        .maybeSingle()

    const trelloApiKey: string | undefined = orgSettings?.trello_api_key
    const trelloToken: string | undefined = orgSettings?.trello_token

    if (!trelloApiKey || !trelloToken) {
        return jsonResponse({ error: 'Credenciais do Trello não configuradas.' }, 422)
    }

    // Passo 1: busca o idBoard do card
    const cardUrl = new URL(`https://api.trello.com/1/cards/${cardId}`)
    cardUrl.searchParams.set('key', trelloApiKey)
    cardUrl.searchParams.set('token', trelloToken)
    cardUrl.searchParams.set('fields', 'idBoard')

    let cardResponse: Response
    try {
        cardResponse = await fetch(cardUrl.toString())
    } catch {
        return jsonResponse({ error: 'Falha ao consultar dados do Trello.' }, 502)
    }
    if (!cardResponse.ok) {
        return jsonResponse({ error: 'Falha ao consultar dados do Trello.' }, 502)
    }
    const cardData: { idBoard: string } = await cardResponse.json()
    const boardId = cardData.idBoard

    // Passo 2: busca as listas abertas do board
    const listsUrl = new URL(`https://api.trello.com/1/boards/${boardId}/lists`)
    listsUrl.searchParams.set('key', trelloApiKey)
    listsUrl.searchParams.set('token', trelloToken)
    listsUrl.searchParams.set('fields', 'id,name')
    listsUrl.searchParams.set('filter', 'open')

    let listsResponse: Response
    try {
        listsResponse = await fetch(listsUrl.toString())
    } catch {
        return jsonResponse({ error: 'Falha ao consultar listas do Trello.' }, 502)
    }
    if (!listsResponse.ok) {
        return jsonResponse({ error: 'Falha ao consultar listas do Trello.' }, 502)
    }

    const lists: Array<{ id: string; name: string }> = await listsResponse.json()
    return jsonResponse({ lists })
})
