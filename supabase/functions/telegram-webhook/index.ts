/// <reference path="./types.d.ts" />

import { createClient } from 'npm:@supabase/supabase-js@2'
import { checkSharedSecret } from '../_shared/auth.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function ok() {
    return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
}

async function sendMessage(botToken: string, chatId: number | string, text: string, replyMarkup?: object) {
    const body: Record<string, unknown> = {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
    }
    if (replyMarkup) body.reply_markup = replyMarkup

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    })
}

async function answerCallbackQuery(botToken: string, callbackQueryId: string, text: string) {
    await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackQueryId, text, show_alert: false }),
    })
}

function formatDateBR(dt: string): string {
    const d = new Date(dt)
    if (dt.length === 10) {
        return d.toLocaleDateString('pt-BR', {
            weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
            timeZone: 'America/Sao_Paulo',
        })
    }
    return d.toLocaleDateString('pt-BR', {
        weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
        timeZone: 'America/Sao_Paulo',
    })
}

Deno.serve(async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

    // O Telegram não envia JWT; a origem é validada pelo secret_token registrado no setWebhook
    if (!checkSharedSecret(
        request.headers.get('X-Telegram-Bot-Api-Secret-Token'),
        Deno.env.get('TELEGRAM_WEBHOOK_SECRET'),
    )) {
        return new Response(JSON.stringify({ error: 'Não autorizado.' }), {
            status: 401,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    }

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!botToken || !supabaseUrl || !supabaseServiceKey) {
        console.error('Variáveis de ambiente ausentes.')
        return ok() // Sempre retorna 200 para o Telegram não reenviar
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    let update: Record<string, unknown>
    try {
        update = await request.json()
    } catch {
        return ok()
    }

    // -------------------------------------------------------------------------
    // Mensagem de texto recebida
    // -------------------------------------------------------------------------
    const message = update.message as Record<string, unknown> | undefined
    if (message) {
        const chatId = (message.chat as Record<string, unknown>)?.id as number
        const text = ((message.text as string) || '').trim()

        // Comando /vincular <token>
        const match = text.match(/^\/vincular\s+([a-zA-Z0-9_-]+)/)
        if (match) {
            const linkToken = match[1]

            const { data: profile, error } = await supabase
                .from('user_profiles')
                .select('id, full_name, telegram_chat_id')
                .eq('telegram_link_token', linkToken)
                .maybeSingle()

            if (error || !profile) {
                await sendMessage(botToken, chatId,
                    '❌ <b>Token inválido.</b>\n\nVerifique o código em Configurações › Perfil e tente novamente.')
                return ok()
            }

            if (profile.telegram_chat_id && profile.telegram_chat_id !== chatId) {
                await sendMessage(botToken, chatId,
                    '⚠️ Este token já foi utilizado por outra conta.')
                return ok()
            }

            await supabase
                .from('user_profiles')
                .update({ telegram_chat_id: chatId, telegram_link_token: null })
                .eq('id', profile.id)

            await sendMessage(botToken, chatId,
                `✅ <b>Conta vinculada com sucesso!</b>\n\nOlá, ${profile.full_name || 'usuário'}! Você receberá lembretes e poderá confirmar presença em reuniões por aqui.`)
            return ok()
        }

        // Verificar se há comentário pendente para este usuário (não comanda)
        if (!text.startsWith('/')) {
            const { data: commentReq } = await supabase
                .from('telegram_comment_requests')
                .select('id, card_id, card_name, organization_id')
                .eq('telegram_chat_id', chatId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()

            if (commentReq) {
                // Remove o pedido (seja qual for o resultado abaixo)
                await supabase
                    .from('telegram_comment_requests')
                    .delete()
                    .eq('id', commentReq.id)

                await sendMessage(botToken, chatId, '⚠️ A integração de tarefas não está configurada. O comentário não foi enviado.')
                return ok()
            }
        }

        // /reunioes, /atas, /tarefas — comandos de consulta
        if (text === '/menu' || text === '/reunioes' || text === '/entrevistas' || text === '/atas' || text === '/tarefas') {
            // Identifica o usuário pelo chat_id
            const [profileRes, contactRes] = await Promise.all([
                supabase
                    .from('user_profiles')
                    .select('id, full_name, organization_id')
                    .eq('telegram_chat_id', chatId)
                    .maybeSingle(),
                supabase
                    .from('telegram_contacts')
                    .select('id, full_name, organization_id')
                    .eq('telegram_chat_id', chatId)
                    .maybeSingle(),
            ])

            const qProfile = profileRes.data as { id: string; full_name: string | null; organization_id: string } | null
            const qContact = contactRes.data as { id: string; full_name: string | null; organization_id: string } | null

            if (!qProfile && !qContact) {
                await sendMessage(
                    botToken, chatId,
                    '❌ Sua conta não está vinculada ao sistema.\n\nEnvie /start para obter um código de vinculação ou peça ao secretário para vincular sua conta.',
                )
                return ok()
            }

            const organizationId: string = (qProfile?.organization_id || qContact?.organization_id)!
            const firstName = ((qProfile?.full_name || qContact?.full_name) ?? 'você').split(' ')[0]

            // ── /menu ─────────────────────────────────────────────────────────
            if (text === '/menu') {
                const isInternal = Boolean(qProfile)
                const internalRows = [
                    [
                        { text: '📅 Reuniões', callback_data: '/reunioes' },
                        { text: '🗒 Entrevistas', callback_data: '/entrevistas' },
                    ],
                    [
                        { text: '📋 Atas', callback_data: '/atas' },
                        { text: '✅ Tarefas', callback_data: '/tarefas' },
                    ],
                ]
                const externalRows = [
                    [{ text: '📅 Reuniões', callback_data: '/reunioes' }],
                    [{ text: '📋 Atas', callback_data: '/atas' }],
                ]
                await sendMessage(
                    botToken, chatId,
                    `📋 <b>Menu</b>\n<i>Olá, ${firstName}! Escolha uma opção:</i>`,
                    { inline_keyboard: isInternal ? internalRows : externalRows },
                )
                return ok()
            }

            // ── /reunioes ──────────────────────────────────────────────────────
            if (text === '/reunioes') {
                await sendMessage(botToken, chatId, '⚠️ A consulta de reuniões está indisponível no momento.')
                return ok()
            }

            // ── /entrevistas ───────────────────────────────────────────────────
            if (text === '/entrevistas') {
                if (qContact) {
                    await sendMessage(botToken, chatId, '🔒 O comando /entrevistas está disponível apenas para membros com conta no sistema.')
                    return ok()
                }

                await sendMessage(botToken, chatId, '⚠️ A consulta de entrevistas está indisponível no momento.')
                return ok()
            }

            // ── /atas ──────────────────────────────────────────────────────────
            if (text === '/atas') {
                // Para contatos externos: pré-filtra pelos google_event_id das suas confirmações
                let googleEventIds: string[] | null = null
                if (qContact) {
                    const { data: confirmations } = await supabase
                        .from('meeting_confirmations')
                        .select('google_event_id')
                        .eq('telegram_contact_id', qContact.id)
                    googleEventIds = (confirmations || []).map((c: { google_event_id: string }) => c.google_event_id)
                    if (googleEventIds.length === 0) {
                        await sendMessage(botToken, chatId, `📋 Olá, ${firstName}! Nenhuma ata encontrada para você.`)
                        return ok()
                    }
                }

                let minutesQuery = supabase
                    .from('meeting_minutes')
                    .select('title, meeting_at, google_event_id')
                    .eq('organization_id', organizationId)
                    .eq('generation_status', 'ready')
                    .order('meeting_at', { ascending: false })
                    .limit(5)

                if (googleEventIds) {
                    minutesQuery = minutesQuery.in('google_event_id', googleEventIds)
                }

                const { data: minutes } = await minutesQuery

                if (!minutes || minutes.length === 0) {
                    await sendMessage(botToken, chatId, `📋 Olá, ${firstName}! Nenhuma ata gerada até o momento.`)
                    return ok()
                }

                let msg = `📋 <b>Últimas atas geradas</b>\n<i>Olá, ${firstName}!</i>\n\n`
                for (const m of minutes as Array<Record<string, unknown>>) {
                    const dateStr = m.meeting_at ? formatDateBR(m.meeting_at as string) : '–'
                    msg += `📄 <b>${m.title as string}</b>\n🕐 ${dateStr}\n\n`
                }

                await sendMessage(botToken, chatId, msg.trim())
                return ok()
            }

            // ── /tarefas ───────────────────────────────────────────────────────
            if (text === '/tarefas') {
                if (qContact) {
                    await sendMessage(
                        botToken, chatId,
                        '🔒 A consulta de tarefas está disponível apenas para membros com conta no sistema. Se precisar verificar uma tarefa, entre em contato com o secretário.',
                    )
                    return ok()
                }

                await sendMessage(botToken, chatId, '⚠️ A consulta de tarefas está indisponível no momento.')
                return ok()
            }


            return ok()
        }

        // /start — gera código de vinculação para contatos externos
        if (text.startsWith('/start')) {
            // Gera código de 8 chars alfanumérico
            const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
            let code = ''
            const arr = new Uint8Array(8)
            crypto.getRandomValues(arr)
            for (const byte of arr) code += chars[byte % chars.length]

            // Upsert: sobrescreve código anterior do mesmo chat_id
            const { error: upsertErr } = await supabase
                .from('telegram_link_codes')
                .upsert({ telegram_chat_id: chatId, code }, { onConflict: 'telegram_chat_id' })

            if (upsertErr) {
                console.error('Erro ao salvar código de vinculação:', upsertErr.message)
                await sendMessage(botToken, chatId,
                    '⚠️ Erro ao gerar código. Tente novamente em instantes.')
                return ok()
            }

            await sendMessage(botToken, chatId,
                `👋 <b>Bem-vindo!</b>

Seu código de vinculação é:

<code>${code}</code>

Informe este código ao secretário da estaca para que ele possa cadastrá-lo e você comece a receber lembretes de reuniões.

<i>O código é válido por 48 horas. Envie /start novamente para gerar um novo.</i>`)
        }

        return ok()
    }

    // -------------------------------------------------------------------------
    // Callback query (clique em botão inline)
    // -------------------------------------------------------------------------
    const callbackQuery = update.callback_query as Record<string, unknown> | undefined
    if (callbackQuery) {
        const callbackQueryId = callbackQuery.id as string
        const chatId = (callbackQuery.from as Record<string, unknown>)?.id as number
        const data = (callbackQuery.data as string) || ''

        // Botões do /menu — reencaminha como mensagem de texto para o mesmo handler
        if (data.startsWith('/')) {
            await answerCallbackQuery(botToken, callbackQueryId, '')
            // Simula mensagem de texto com o comando clicado
            const fakeUpdate = {
                message: {
                    chat: { id: chatId },
                    text: data,
                },
            }
            await fetch(`${supabaseUrl}/functions/v1/telegram-webhook`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${supabaseServiceKey}`,
                    'apikey': supabaseServiceKey,
                    'X-Telegram-Bot-Api-Secret-Token': Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '',
                },
                body: JSON.stringify(fakeUpdate),
            })
            return ok()
        }

        // Formato: c:CONFIRMATION_UUID:yes ou c:CONFIRMATION_UUID:no
        if (data.startsWith('c:')) {
            const parts = data.split(':')
            if (parts.length === 3) {
                const confirmationId = parts[1]
                const answer = parts[2] // 'yes' ou 'no'
                const status = answer === 'yes' ? 'confirmed' : 'declined'

                // Verifica usuário interno (tem login no sistema)
                const { data: profile } = await supabase
                    .from('user_profiles')
                    .select('id, full_name')
                    .eq('telegram_chat_id', chatId)
                    .maybeSingle()

                // Verifica contato externo
                const { data: contact } = await supabase
                    .from('telegram_contacts')
                    .select('id, full_name')
                    .eq('telegram_chat_id', chatId)
                    .maybeSingle()

                if (!profile && !contact) {
                    await answerCallbackQuery(botToken, callbackQueryId, '⚠️ Conta não vinculada.')
                    return ok()
                }

                // Monta filtro de acordo com o tipo de participante
                const filterColumn = profile ? 'user_id' : 'telegram_contact_id'
                const filterValue = profile ? profile.id : contact!.id
                const firstName = (profile?.full_name || contact?.full_name || 'você').split(' ')[0]

                const { error: updateError } = await supabase
                    .from('meeting_confirmations')
                    .update({ status, responded_at: new Date().toISOString() })
                    .eq('id', confirmationId)
                    .eq(filterColumn, filterValue)

                if (updateError) {
                    console.error('Erro ao registrar confirmação:', updateError.message)
                    await answerCallbackQuery(botToken, callbackQueryId, '⚠️ Erro ao registrar. Tente novamente.')
                    return ok()
                }

                const responseText = status === 'confirmed'
                    ? `✅ Presença confirmada! Até lá, ${firstName}!`
                    : `❌ Ausência registrada. Obrigado por avisar!`

                await answerCallbackQuery(botToken, callbackQueryId, responseText)
            }
        }

        // A integração de tarefas está desativada.
        if (data.startsWith('comment:')) {
            await answerCallbackQuery(botToken, callbackQueryId, '⚠️ A integração de tarefas não está configurada.')
            return ok()
        }

        // Botões de status de tarefas antigas.
        if (data.startsWith('task:')) {
            await answerCallbackQuery(botToken, callbackQueryId, '⚠️ A integração de tarefas não está configurada.')
            return ok()
        }
    }

    return ok()
})
