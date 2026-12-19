import { describe, expect, it } from 'vitest'
import {
  integrationUnavailableBody,
  integrationUnavailableResponse,
} from '../../../supabase/functions/_shared/integrationAvailability.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

describe('resposta de integração não configurada', () => {
  it('responde de forma estável sem expor credenciais', async () => {
    const response = integrationUnavailableResponse(new Request('https://local.test', { method: 'POST' }), corsHeaders)

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('application/json')
    await expect(response.json()).resolves.toEqual({
      configured: false,
      error: 'Integração não configurada.',
      items: [],
      lists: [],
      tasks: [],
    })
    expect(JSON.stringify(integrationUnavailableBody)).not.toMatch(/token|api.?key|secret/i)
  })

  it('responde à preflight sem incluir dados de integração', async () => {
    const response = integrationUnavailableResponse(new Request('https://local.test', { method: 'OPTIONS' }), corsHeaders)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('ok')
  })
})
