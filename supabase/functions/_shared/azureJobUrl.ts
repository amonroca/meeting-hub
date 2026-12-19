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

export async function downloadAzureResult(
    contentUrl: unknown,
    fetcher: typeof fetch = fetch,
): Promise<Response | null> {
    if (!isHttpsUrl(contentUrl)) return null

    // O endpoint real não está configurado no repositório; exigir HTTPS e bloquear redirects
    // evita assumir uma allowlist de hosts incompatível com a região/recurso Azure usado.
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
    ) {
        throw new Error('Invalid Azure Speech endpoint.')
    }

    const baseUrl = `${endpointUrl.origin}/speechtotext/transcriptions/${encodeURIComponent(jobId)}`
    return {
        statusUrl: `${baseUrl}?api-version=${SPEECH_API_VERSION}`,
        filesUrl: `${baseUrl}/files?api-version=${SPEECH_API_VERSION}`,
    }
}
