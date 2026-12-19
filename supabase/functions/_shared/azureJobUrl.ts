const SPEECH_API_VERSION = '2024-11-15'

export interface AzureJobUrls {
    statusUrl: string
    filesUrl: string
}

export function isValidAzureJobId(jobId: unknown): jobId is string {
    return typeof jobId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(jobId)
}

export function isSafeStoragePath(storagePath: unknown): storagePath is string {
    return typeof storagePath === 'string'
        && storagePath.length > 0
        && storagePath.trim() === storagePath
        && !storagePath.startsWith('/')
        && !storagePath.startsWith('\\')
        && !/^[A-Za-z]:[\\/]/.test(storagePath)
        && !storagePath.includes('..')
}

export function isHttpsUrl(value: unknown): value is string {
    if (typeof value !== 'string') return false

    try {
        const url = new URL(value)
        return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password
    } catch {
        return false
    }
}

export function isAllowedAzureSpeechHost(hostname: unknown): hostname is string {
    if (typeof hostname !== 'string') return false

    const host = hostname.toLowerCase()
    return host === 'api.cognitive.microsoft.com'
        || host.endsWith('.api.cognitive.microsoft.com')
        || host === 'cognitiveservices.azure.com'
        || host.endsWith('.cognitiveservices.azure.com')
}

export async function downloadAzureResult(
    contentUrl: unknown,
    fetcher: typeof fetch = fetch,
): Promise<Response | null> {
    if (!isHttpsUrl(contentUrl)) return null

    try {
        return await fetcher(contentUrl, { redirect: 'error' })
    } catch {
        return null
    }
}

export function buildAzureJobUrls(jobId: unknown, endpoint: unknown): AzureJobUrls {
    if (!isValidAzureJobId(jobId)) {
        throw new Error('Invalid Azure Speech job ID.')
    }
    if (typeof endpoint !== 'string' || !endpoint.trim()) {
        throw new Error('Invalid Azure Speech endpoint.')
    }

    let endpointUrl: URL
    try {
        endpointUrl = new URL(endpoint)
    } catch {
        throw new Error('Invalid Azure Speech endpoint.')
    }

    if (
        endpointUrl.protocol !== 'https:'
        || !endpointUrl.hostname
        || endpointUrl.username
        || endpointUrl.password
        || endpointUrl.search
        || endpointUrl.hash
        || endpointUrl.pathname !== '/'
        || !isAllowedAzureSpeechHost(endpointUrl.hostname)
    ) {
        throw new Error('Invalid Azure Speech endpoint.')
    }

    const baseUrl = `${endpointUrl.origin}/speechtotext/transcriptions/${encodeURIComponent(jobId)}`
    return {
        statusUrl: `${baseUrl}?api-version=${SPEECH_API_VERSION}`,
        filesUrl: `${baseUrl}/files?api-version=${SPEECH_API_VERSION}`,
    }
}
