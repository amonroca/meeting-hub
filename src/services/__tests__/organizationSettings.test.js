import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createChain } from '../../test/supabaseChain.js'

const { mockFrom, mockRpc } = vi.hoisted(() => ({
    mockFrom: vi.fn(),
    mockRpc: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({
    isSupabaseConfigured: true,
    getSupabaseClient: vi.fn(() => ({ from: mockFrom, rpc: mockRpc })),
    supabase: null,
}))

import {
    getOrganizationSettings,
    saveOrganizationSettings,
    getTrelloCredentialsStatus,
    setTrelloCredentials,
} from '../organizationSettings.js'

beforeEach(() => {
    vi.clearAllMocks()
    mockFrom.mockReturnValue(createChain({ data: null, error: null }))
    mockRpc.mockResolvedValue({ data: null, error: null })
})

describe('getOrganizationSettings', () => {
    it('retorna null quando organizationId não é fornecido', async () => {
        const result = await getOrganizationSettings('')
        expect(result).toBeNull()
    })

    it('retorna os dados quando Supabase responde com sucesso', async () => {
        const fakeSettings = { drive_root_folder_id: 'abc', type_folder_map: {} }
        mockFrom.mockReturnValue(createChain({ data: fakeSettings, error: null }))

        const result = await getOrganizationSettings('org-123')
        expect(result).toEqual(fakeSettings)
        expect(mockFrom.mock.results[0].value.select).toHaveBeenCalledWith(
            'drive_root_folder_id, type_folder_map, minutes_prompt, trello_list_map, trello_board_id'
        )
    })

    it('lança erro quando Supabase retorna erro', async () => {
        const supabaseError = new Error('Permission denied')
        mockFrom.mockReturnValue(createChain({ data: null, error: supabaseError }))

        await expect(getOrganizationSettings('org-123')).rejects.toThrow('Permission denied')
    })
})

describe('saveOrganizationSettings', () => {
    it('chama upsert com os dados corretos', async () => {
        const chain = createChain({ error: null })
        mockFrom.mockReturnValue(chain)

        await saveOrganizationSettings('org-123', {
            typeFolderMap: { conselho_estaca: 'pasta/atas' },
            driveRootFolderId: 'root-id',
            trelloApiKey: 'must-not-be-saved',
            trelloToken: 'must-not-be-saved',
        })

        expect(mockFrom).toHaveBeenCalledWith('organization_settings')
        expect(chain.upsert).toHaveBeenCalledWith(expect.any(Object), { onConflict: 'organization_id' })
        expect(chain.upsert.mock.calls[0][0]).not.toHaveProperty('trello_api_key')
        expect(chain.upsert.mock.calls[0][0]).not.toHaveProperty('trello_token')
    })

    it('lança erro quando Supabase retorna erro no upsert', async () => {
        const supabaseError = new Error('Unique constraint')
        const chain = createChain({ error: supabaseError })
        mockFrom.mockReturnValue(chain)

        await expect(
            saveOrganizationSettings('org-123', { typeFolderMap: {} })
        ).rejects.toThrow('Unique constraint')
    })
})

describe('Trello credentials', () => {
    it('reads only the credential status through the admin RPC', async () => {
        const status = { api_key_configurada: true, token_configurado: true, updated_at: '2026-01-01' }
        mockRpc.mockResolvedValue({ data: status, error: null })

        await expect(getTrelloCredentialsStatus()).resolves.toEqual(status)
        expect(mockRpc).toHaveBeenCalledWith('get_trello_credentials_status')
    })

    it('writes credentials through the dedicated RPC', async () => {
        await setTrelloCredentials('new-key', 'new-token')

        expect(mockRpc).toHaveBeenCalledWith('set_trello_credentials', {
            p_api_key: 'new-key',
            p_token: 'new-token',
        })
    })
})
