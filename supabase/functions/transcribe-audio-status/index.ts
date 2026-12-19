import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { authenticate } from '../_shared/auth.ts'
import { buildAzureJobUrls, downloadAzureResult, isHttpsUrl, isSafeStoragePath, isValidAzureJobId } from '../_shared/azureJobUrl.ts'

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

const BUCKET = 'audio-transcriptions'

interface RecognizedPhrase {
    speaker?: number
    nBest?: Array<{ display: string }>
}

interface ResultFile {
    kind: string
    links: { contentUrl: string }
}

function formatTranscriptWithDiarization(phrases: RecognizedPhrase[]): string {
    if (!phrases?.length) return ''

    const lines: string[] = []
    let currentSpeaker: number | null = null
    let currentChunks: string[] = []

    function flush() {
        if (!currentChunks.length) return
        const label = currentSpeaker != null ? `Palestrante ${currentSpeaker}` : 'Desconhecido'
        lines.push(`${label}: ${currentChunks.join(' ')}`)
        currentChunks = []
    }

    for (const phrase of phrases) {
        const text = phrase.nBest?.[0]?.display?.trim()
        if (!text) continue
        const speaker = phrase.speaker ?? null

        if (speaker !== currentSpeaker) {
            flush()
            currentSpeaker = speaker
        }
        currentChunks.push(text)
    }
    flush()

    return lines.join('\n')
}

Deno.serve(async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

    const auth = await authenticate(request)
    if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status)

    let body: unknown
    try {
        body = await request.json()
    } catch {
        return jsonResponse({ error: 'Body inválido.' }, 400)
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return jsonResponse({ error: 'Body inválido.' }, 400)
    }

    const requestBody = body as Record<string, unknown>
    if ('jobUrl' in requestBody) {
        return jsonResponse({ error: 'jobUrl não é aceito; informe jobId.' }, 400)
    }

    const { jobId, storagePath } = requestBody
    if (!isValidAzureJobId(jobId)) return jsonResponse({ error: 'jobId inválido.' }, 400)
    if (!isSafeStoragePath(storagePath)) return jsonResponse({ error: 'storagePath inválido.' }, 400)

    const speechKey = Deno.env.get('AZURE_SPEECH_KEY')
    const speechEndpoint = Deno.env.get('AZURE_SPEECH_ENDPOINT')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!speechKey) return jsonResponse({ error: 'AZURE_SPEECH_KEY não configurada.' }, 500)
    if (!speechEndpoint) return jsonResponse({ error: 'AZURE_SPEECH_ENDPOINT não configurado.' }, 500)
    if (!supabaseUrl || !supabaseServiceKey) return jsonResponse({ error: 'Variáveis Supabase não configuradas.' }, 500)

    let jobUrls: ReturnType<typeof buildAzureJobUrls>
    try {
        jobUrls = buildAzureJobUrls(jobId, speechEndpoint)
    } catch {
        return jsonResponse({ error: 'AZURE_SPEECH_ENDPOINT inválido.' }, 500)
    }

    // Consulta status do job no Azure
    const statusResponse = await fetch(jobUrls.statusUrl, {
        redirect: 'error',
        headers: { 'Ocp-Apim-Subscription-Key': speechKey },
    })

    if (!statusResponse.ok) {
        return jsonResponse({ error: 'Falha ao consultar status do job.' }, 502)
    }

    const job = await statusResponse.json()
    const status: string = job.status // NotStarted | Running | Succeeded | Failed

    if (status === 'NotStarted' || status === 'Running') {
        return jsonResponse({ status: 'running' })
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    if (status === 'Failed') {
        // Limpa Storage e job antes de retornar erro
        await supabase.storage.from(BUCKET).remove([storagePath])
        await fetch(jobUrls.statusUrl, {
            method: 'DELETE',
            redirect: 'error',
            headers: { 'Ocp-Apim-Subscription-Key': speechKey },
        })
        const reason = job.properties?.error?.message || 'Falha desconhecida na transcrição.'
        return jsonResponse({ status: 'failed', error: reason })
    }

    // Succeeded — busca lista de arquivos de resultado ANTES de apagar o job
    const filesResponse = await fetch(jobUrls.filesUrl, {
        redirect: 'error',
        headers: { 'Ocp-Apim-Subscription-Key': speechKey },
    })

    if (!filesResponse.ok) {
        await supabase.storage.from(BUCKET).remove([storagePath])
        await fetch(jobUrls.statusUrl, {
            method: 'DELETE',
            redirect: 'error',
            headers: { 'Ocp-Apim-Subscription-Key': speechKey },
        })
        return jsonResponse({ status: 'failed', error: 'Falha ao obter arquivos do resultado.' })
    }

    const filesData = await filesResponse.json()
    const transcriptionFile = (filesData.values as ResultFile[])
        ?.find((f) => f.kind === 'Transcription')

    if (!transcriptionFile) {
        await supabase.storage.from(BUCKET).remove([storagePath])
        await fetch(jobUrls.statusUrl, {
            method: 'DELETE',
            redirect: 'error',
            headers: { 'Ocp-Apim-Subscription-Key': speechKey },
        })
        return jsonResponse({ status: 'failed', error: 'Arquivo de transcrição não encontrado no resultado.' })
    }

    const contentUrl = transcriptionFile.links?.contentUrl
    if (!isHttpsUrl(contentUrl)) {
        await supabase.storage.from(BUCKET).remove([storagePath])
        await fetch(jobUrls.statusUrl, {
            method: 'DELETE',
            redirect: 'error',
            headers: { 'Ocp-Apim-Subscription-Key': speechKey },
        })
        return jsonResponse({ status: 'failed', error: 'URL do resultado inválida.' })
    }

    const resultResponse = await downloadAzureResult(contentUrl)
    if (!resultResponse?.ok) {
        await supabase.storage.from(BUCKET).remove([storagePath])
        await fetch(jobUrls.statusUrl, {
            method: 'DELETE',
            redirect: 'error',
            headers: { 'Ocp-Apim-Subscription-Key': speechKey },
        })
        return jsonResponse({ status: 'failed', error: 'Falha ao baixar o resultado da transcrição.' })
    }

    const result = await resultResponse.json()
    const transcript = formatTranscriptWithDiarization(result.recognizedPhrases || [])

    // Limpeza após obter o resultado com sucesso
    await supabase.storage.from(BUCKET).remove([storagePath])
    await fetch(jobUrls.statusUrl, {
        method: 'DELETE',
        redirect: 'error',
        headers: { 'Ocp-Apim-Subscription-Key': speechKey },
    })

    if (!transcript) {
        return jsonResponse({ status: 'failed', error: 'A transcrição retornou vazia.' })
    }

    return jsonResponse({ status: 'succeeded', transcript })
})
