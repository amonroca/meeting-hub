import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createChain } from '../../test/supabaseChain.js'

const { mockFrom } = vi.hoisted(() => ({
    mockFrom: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({
    isSupabaseConfigured: true,
    getSupabaseClient: vi.fn(() => ({ from: mockFrom })),
}))

import { getOrganizationSettings, saveOrganizationSettings } from '../organizationSettings.js'

beforeEach(() => {
    vi.clearAllMocks()
    mockFrom.mockReturnValue(createChain({ data: null, error: null }))
})

describe('getOrganizationSettings', () => {
    it('retorna null quando organizationId não é fornecido', async () => {
        await expect(getOrganizationSettings('')).resolves.toBeNull()
    })

    it('busca somente o prompt de geração de atas', async () => {
        const settings = { minutes_prompt: 'Prompt de teste' }
        const chain = createChain({ data: settings, error: null })
        mockFrom.mockReturnValue(chain)

        await expect(getOrganizationSettings('org-123')).resolves.toEqual(settings)
        expect(mockFrom).toHaveBeenCalledWith('organization_settings')
        expect(chain.select).toHaveBeenCalledWith('minutes_prompt')
    })

    it('propaga erros de leitura', async () => {
        const error = new Error('Permission denied')
        mockFrom.mockReturnValue(createChain({ data: null, error }))

        await expect(getOrganizationSettings('org-123')).rejects.toThrow('Permission denied')
    })
})

describe('saveOrganizationSettings', () => {
    it('salva somente a preferência de prompt', async () => {
        const chain = createChain({ error: null })
        mockFrom.mockReturnValue(chain)

        await saveOrganizationSettings('org-123', { minutesPrompt: 'Prompt atualizado' })

        expect(mockFrom).toHaveBeenCalledWith('organization_settings')
        expect(chain.upsert).toHaveBeenCalledWith(
            { organization_id: 'org-123', minutes_prompt: 'Prompt atualizado' },
            { onConflict: 'organization_id' },
        )
    })

    it('propaga erros de gravação', async () => {
        const error = new Error('Unique constraint')
        mockFrom.mockReturnValue(createChain({ error }))

        await expect(saveOrganizationSettings('org-123', { minutesPrompt: 'Prompt' })).rejects.toThrow('Unique constraint')
    })
})
