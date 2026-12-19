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

interface Payload {
    organizationId: string
    cardId?: string
    minuteId?: string
    cardName: string
    meetingTitle: string
    description?: string
    recipientChatId?: number | string
    recipientName?: string
    responsible?: string
}

async function sendTelegramMessage(botToken: string, chatId: number | string, text: string) {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    })
}

Deno.serve(async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!botToken || !supabaseUrl || !supabaseServiceKey) {
        return jsonResponse({ error: 'Variáveis de ambiente ausentes.' }, 500)
    }

    const rawBody = await request.json().catch(() => null)
    const auth = await authenticate(request, rawBody?.organizationId)
    if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status)
    if (!rawBody || typeof rawBody !== 'object') {
        return jsonResponse({ error: 'Body inválido.' }, 400)
    }

    const payload = rawBody as Payload
    const { cardName, meetingTitle, description, recipientChatId, recipientName, responsible } = payload
    const organizationId = auth.organizationId
    if (!organizationId || !cardName || !meetingTitle) {
        return jsonResponse({ error: 'Campos obrigatórios: organizationId, cardName, meetingTitle.' }, 400)
    }
    if (!recipientChatId && !responsible) {
        return jsonResponse({ error: 'Informe recipientChatId ou responsible.' }, 400)
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)
    const { data: telegramSettings } = await supabase
        .from('organization_settings')
        .select('telegram_bot_token')
        .eq('organization_id', organizationId)
        .maybeSingle()
    const effectiveBotToken = telegramSettings?.telegram_bot_token || botToken

    let chatId: number | string | undefined = recipientChatId
    let displayName = recipientName || responsible || 'usuário'

    if (!chatId) {
        const findByName = async (table: string) => {
            const exact = await supabase
                .from(table)
                .select('full_name, telegram_chat_id')
                .eq('organization_id', organizationId)
                .ilike('full_name', responsible)
                .not('telegram_chat_id', 'is', null)
                .maybeSingle()
            if (exact.data) return exact.data
            const partial = await supabase
                .from(table)
                .select('full_name, telegram_chat_id')
                .eq('organization_id', organizationId)
                .ilike('full_name', `%${responsible}%`)
                .not('telegram_chat_id', 'is', null)
                .maybeSingle()
            return partial.data
        }

        const internalUser = await findByName('user_profiles')
        const externalContact = internalUser ? null : await findByName('telegram_contacts')
        chatId = internalUser?.telegram_chat_id ?? externalContact?.telegram_chat_id
        if (!chatId) {
            return jsonResponse({ error: `Nenhum Telegram vinculado para o responsável "${responsible}".` }, 404)
        }
        displayName = internalUser?.full_name || externalContact?.full_name || responsible || 'usuário'
    }

    const descLine = description?.trim() ? `\n\n📝 ${description.trim()}` : ''
    const firstName = displayName.split(' ')[0]
    const messageText =
        `📋 <b>Tarefa pendente</b>\n\nOlá, ${firstName}! Você tem uma tarefa atribuída:\n\n<b>${cardName}</b>${descLine}\n\n🗓 ${meetingTitle}`

    await sendTelegramMessage(effectiveBotToken, chatId, messageText)
    return jsonResponse({ ok: true })
})
