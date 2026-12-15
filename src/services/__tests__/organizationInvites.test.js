import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('../../lib/supabase', () => ({
    isSupabaseConfigured: true,
    getSupabaseClient: () => ({ from, rpc }),
}))

import { createInvite, listPendingInvites, removeMember, revokeInvite } from '../organizationInvites'

beforeEach(() => {
    vi.resetAllMocks()
})

describe('organization invite management', () => {
    it('lista apenas convites pendentes da organização sem buscar o hash', async () => {
        const query = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            gt: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({ data: [{ id: 'i1' }], error: null }),
        }
        from.mockReturnValue(query)
        expect(await listPendingInvites('org1')).toEqual([{ id: 'i1' }])
        expect(from).toHaveBeenCalledWith('organization_invites')
        expect(query.select).toHaveBeenCalledWith('id, email, role, expires_at, created_at')
        expect(query.eq).toHaveBeenCalledWith('organization_id', 'org1')
        expect(query.is).toHaveBeenCalledWith('accepted_at', null)
        expect(query.is).toHaveBeenCalledWith('revoked_at', null)
        expect(query.gt).toHaveBeenCalledWith('expires_at', expect.any(String))
    })

    it('usa os parâmetros esperados pelas RPCs', async () => {
        rpc.mockResolvedValueOnce({ data: { token: 'token' }, error: null })
            .mockResolvedValue({ error: null })
        expect(await createInvite('new@test.com', 'admin')).toEqual({ token: 'token' })
        await revokeInvite('i1')
        await removeMember('u1')
        expect(rpc).toHaveBeenNthCalledWith(1, 'create_invite', { p_email: 'new@test.com', p_role: 'admin', p_expires_in_days: 7 })
        expect(rpc).toHaveBeenNthCalledWith(2, 'revoke_invite', { p_invite_id: 'i1' })
        expect(rpc).toHaveBeenNthCalledWith(3, 'remove_member', { p_user_id: 'u1' })
    })

    it('propaga erros e rejeita resposta de criação sem token', async () => {
        rpc.mockResolvedValueOnce({ data: null, error: new Error('Sem permissão') })
            .mockResolvedValueOnce({ data: {}, error: null })
        await expect(revokeInvite('i1')).rejects.toThrow('Sem permissão')
        await expect(createInvite('new@test.com', 'user')).rejects.toThrow('Não foi possível gerar')
    })
})
