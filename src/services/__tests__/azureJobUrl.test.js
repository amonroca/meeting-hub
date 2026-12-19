import { describe, expect, it, vi } from 'vitest'
import {
  buildAzureJobUrls,
  downloadAzureResult,
  isHttpsUrl,
  isSafeStoragePath,
  isValidAzureJobId,
} from '../../../supabase/functions/_shared/azureJobUrl.ts'

const ENDPOINT = 'https://eastus.api.cognitive.microsoft.com/'
const JOB_ID = '123e4567-e89b-12d3-a456-426614174000'

describe('buildAzureJobUrls', () => {
  it('builds the status and files URLs from the configured endpoint', () => {
    expect(buildAzureJobUrls(JOB_ID, ENDPOINT)).toEqual({
      statusUrl: `https://eastus.api.cognitive.microsoft.com/speechtotext/transcriptions/${JOB_ID}?api-version=2024-11-15`,
      filesUrl: `https://eastus.api.cognitive.microsoft.com/speechtotext/transcriptions/${JOB_ID}/files?api-version=2024-11-15`,
    })
  })

  it.each([
    'short',
    '123e4567/e89b-12d3',
    '..',
    '123e4567..e89b',
    '123e4567 e89b',
    '123e4567?e89b',
    '123e4567#e89b',
    'https://attacker.example/job',
  ])('rejects invalid job ID %s', (jobId) => {
    expect(() => buildAzureJobUrls(jobId, ENDPOINT)).toThrow()
  })

  it('accepts a GUID job ID', () => {
    expect(isValidAzureJobId(JOB_ID)).toBe(true)
  })

  it('does not build a URL when only a client-supplied URL could be provided', () => {
    expect(() => buildAzureJobUrls(undefined, ENDPOINT)).toThrow()
  })

  it.each([
    undefined,
    '',
    'not a URL',
    'http://eastus.api.cognitive.microsoft.com',
    '******eastus.api.cognitive.microsoft.com',
    'https://eastus.api.cognitive.microsoft.com/path',
    'https://eastus.api.cognitive.microsoft.com?query=1',
    'https://evilapi.cognitive.microsoft.com/',
    'https://api.cognitive.microsoft.com.evil.example/',
    'https://eastus.cognitiveservices.azure.com.evil.example/',
    'https://custom.example.com/',
  ])('rejects invalid endpoint %s', (endpoint) => {
    expect(() => buildAzureJobUrls(JOB_ID, endpoint)).toThrow()
  })

  it('accepts Azure Speech hosts by hostname label suffix', () => {
    expect(() => buildAzureJobUrls(JOB_ID, 'https://eastus.api.cognitive.microsoft.com/')).not.toThrow()
    expect(() => buildAzureJobUrls(JOB_ID, 'https://eastus.cognitiveservices.azure.com/')).not.toThrow()
  })
})

describe('isSafeStoragePath', () => {
  it('accepts a relative storage object path', () => {
    expect(isSafeStoragePath('meeting-1/transcription.json')).toBe(true)
  })

  it.each(['', ' /absolute', '/absolute', '\\absolute', 'C:\\absolute', 'audio/../file'])(
    'rejects unsafe storage path %s',
    (storagePath) => {
      expect(isSafeStoragePath(storagePath)).toBe(false)
    },
  )
})

describe('isHttpsUrl', () => {
  it('accepts HTTPS URLs without embedded credentials', () => {
    expect(isHttpsUrl('https://results.example.com/transcript.json')).toBe(true)
  })

  it.each([
    'http://results.example.com/transcript.json',
    'file:///tmp/transcript.json',
    'not a URL',
  ])('rejects non-HTTPS or malformed URL %s', (url) => {
    expect(isHttpsUrl(url)).toBe(false)
  })
})

describe('downloadAzureResult', () => {
  it('desativa redirects ao baixar um resultado HTTPS', async () => {
    const fetcher = vi.fn(async () => new Response('{}'))

    const response = await downloadAzureResult('https://results.example.com/transcript.json', fetcher)

    expect(response).toBeInstanceOf(Response)
    expect(fetcher).toHaveBeenCalledWith(
      'https://results.example.com/transcript.json',
      { redirect: 'error' },
    )
  })

  it('retorna null para URL inválida ou falha de rede sem propagar detalhes', async () => {
    const fetcher = vi.fn(async () => { throw new Error('redirect to private host') })

    expect(await downloadAzureResult('http://results.example.com/transcript.json', fetcher)).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
    expect(await downloadAzureResult('https://results.example.com/transcript.json', fetcher)).toBeNull()
  })
})
