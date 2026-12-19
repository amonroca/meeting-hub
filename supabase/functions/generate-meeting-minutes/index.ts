/// <reference path="./types.d.ts" />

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
        headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
        },
    })
}

function meetingTypeLabel(meetingType: string): string {
    const labels: Record<string, string> = {
        conselho_estaca: 'Reunião de Conselho da Estaca',
        coordenacao_missionaria_estaca: 'Reunião de Coordenação Missionária da Estaca',
        presidencia_estaca: 'Reunião de Presidência da Estaca',
        sumo_conselho_estaca: 'Reunião do Sumo Conselho da Estaca',
        outras: 'Outras Reuniões',
    }
    return labels[meetingType] || meetingType
}

async function generateMinutesWithAI(
    title: string,
    meetingType: string,
    meetingAt: string,
    transcript: string,
    attendees: string[],
    customPrompt?: string,
): Promise<string> {
    const endpoint = Deno.env.get('AZURE_OPENAI_ENDPOINT')
    const apiKey = Deno.env.get('AZURE_OPENAI_API_KEY')
    const deployment = Deno.env.get('AZURE_OPENAI_DEPLOYMENT') || 'gpt-4.1-mini'

    if (!endpoint || !apiKey) {
        throw new Error('As secrets AZURE_OPENAI_ENDPOINT e AZURE_OPENAI_API_KEY são obrigatórias.')
    }

    const formattedDate = new Date(meetingAt).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        timeZone: 'America/Sao_Paulo',
    })
    const attendeesList = attendees.length > 0 ? attendees.join(', ') : 'Não informados'
    const systemPrompt = customPrompt || `Você é um secretário eclesiástico experiente da Igreja de Jesus Cristo dos Santos dos Últimos Dias.
Sua função é redigir atas de reuniões de forma clara, objetiva e respeitosa, seguindo o estilo formal das atas eclesiásticas.
Use linguagem formal em português brasileiro.
Estruture a ata com as seções: Abertura, Presentes, Pontos Discutidos, Decisões e Encaminhamentos, e Encerramento.
Não invente informações que não estejam na transcrição.`
    const hasDiarization = /^Palestrante \d+:/m.test(transcript)
    const diarizationNote = hasDiarization
        ? `\nOBSERVAÇÃO SOBRE A TRANSCRIÇÃO: A transcrição foi gerada com diarização automática. Os rótulos "Palestrante 1:", "Palestrante 2:" etc. identificam locutor por locutor, mas os nomes reais não são conhecidos. Use esses rótulos para atribuir falas, propostas, decisões e tarefas às pessoas corretas na ata — mencionando "um dos presentes", "outro membro" ou, se possível, inferindo pelo contexto quem falou. Não inclua os rótulos numéricos literalmente na ata.\n`
        : ''
    const userPrompt = `Gere uma ata formal para a seguinte reunião:

**Título:** ${title}
**Tipo:** ${meetingType}
**Data:** ${formattedDate}
**Presentes:** ${attendeesList}
${diarizationNote}
**Transcrição:**
${transcript}

IMPORTANTE: NÃO inclua um bloco de cabeçalho com Título, Tipo, Data ou Presentes na ata — esse bloco já é gerado automaticamente pelo sistema. Comece diretamente pela primeira seção do corpo da ata (ex.: ## Abertura). Siga exatamente o formato e as instruções definidas no sistema.`

    const response = await fetch(`${endpoint.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + apiKey,
        },
        body: JSON.stringify({
            model: deployment,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
            ],
            temperature: 0.3,
            max_tokens: 4096,
        }),
    })

    if (!response.ok) {
        throw new Error('Falha ao gerar a ata com o serviço de IA.')
    }

    const data: AzureOpenAIResponse = await response.json()
    const content = data.choices?.[0]?.message?.content
    if (!content) throw new Error('O serviço de IA retornou uma resposta vazia.')
    return content
}

Deno.serve(async (request: Request) => {
    if (request.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !supabaseServiceKey) {
        return jsonResponse({ error: 'Variáveis de ambiente do Supabase não configuradas.' }, 500)
    }

    const rawBody = await request.json().catch(() => null)
    const auth = await authenticate(request, rawBody?.organizationId)
    if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status)
    if (!rawBody || typeof rawBody !== 'object') {
        return jsonResponse({ error: 'Body inválido. Envie um JSON válido.' }, 400)
    }

    const payload = rawBody as GenerateMinutesPayload
    const { googleEventId, title, meetingType, meetingAt, transcript, attendees = [] } = payload
    const organizationId = auth.organizationId
    if (!googleEventId || !title || !meetingType || !meetingAt || !transcript || !organizationId) {
        return jsonResponse(
            { error: 'Campos obrigatórios: googleEventId, title, meetingType, meetingAt, transcript, organizationId.' },
            400,
        )
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)
    const { error: upsertError } = await supabase.from('meeting_minutes').upsert(
        {
            organization_id: organizationId,
            google_event_id: googleEventId,
            title,
            meeting_type: meetingType,
            meeting_at: meetingAt,
            drive_file_id: null,
            drive_file_url: null,
            minutes_content: null,
            trello_cards: [],
            attendees,
            generation_status: 'processing',
        },
        { onConflict: 'organization_id,google_event_id' },
    )
    if (upsertError) {
        return jsonResponse({ error: `Falha ao registrar ata no banco: ${upsertError.message}` }, 500)
    }

    try {
        const { data: orgSettings } = await supabase
            .from('organization_settings')
            .select('minutes_prompt')
            .eq('organization_id', organizationId)
            .maybeSingle()

        const minutesContent = await generateMinutesWithAI(
            title,
            meetingTypeLabel(meetingType),
            meetingAt,
            transcript,
            attendees,
            orgSettings?.minutes_prompt || undefined,
        )

        const formattedDate = new Date(meetingAt).toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
            timeZone: 'America/Sao_Paulo',
        })
        const attendeesList = attendees.length > 0 ? attendees.join(', ') : 'Não informados'
        const contentWithoutTitle = minutesContent.replace(/^#\s+Ata da Reuni[aã]o\s*\n*/i, '')
        const fullContent = `# Ata da Reunião\n\n**Título:** ${title}\n**Tipo:** ${meetingTypeLabel(meetingType)}\n**Data:** ${formattedDate}\n**Presentes:** ${attendeesList}\n\n${contentWithoutTitle}`

        const { error: updateError } = await supabase
            .from('meeting_minutes')
            .update({
                drive_file_id: null,
                drive_file_url: null,
                drive_folder_id: null,
                minutes_content: fullContent,
                summary: minutesContent.slice(0, 500),
                trello_cards: [],
                generation_status: 'ready',
                updated_at: new Date().toISOString(),
            })
            .eq('organization_id', organizationId)
            .eq('google_event_id', googleEventId)

        if (updateError) throw new Error(`Falha ao salvar a ata no banco: ${updateError.message}`)

        return jsonResponse({ success: true, minutesContent: fullContent })
    } catch (err) {
        await supabase
            .from('meeting_minutes')
            .update({
                generation_status: 'failed',
                updated_at: new Date().toISOString(),
            })
            .eq('organization_id', organizationId)
            .eq('google_event_id', googleEventId)

        const message = err instanceof Error ? err.message : 'Falha ao gerar a ata.'
        return jsonResponse({ error: message }, 500)
    }
})
