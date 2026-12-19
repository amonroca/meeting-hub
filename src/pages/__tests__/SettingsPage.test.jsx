import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../hooks/useAuth', () => ({ useAuth: vi.fn() }))

vi.mock('../../services/organizationSettings', () => ({
    getOrganizationSettings: vi.fn().mockResolvedValue(null),
    saveOrganizationSettings: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../services/telegram', () => ({
    generateTelegramLinkToken: vi.fn().mockResolvedValue('tok-abc'),
    getTelegramStatus: vi.fn().mockResolvedValue(null),
    unlinkTelegram: vi.fn().mockResolvedValue(undefined),
    listTelegramContacts: vi.fn().mockResolvedValue([]),
    addTelegramContact: vi.fn().mockResolvedValue({}),
    removeTelegramContact: vi.fn().mockResolvedValue(undefined),
    listOrgUsers: vi.fn().mockResolvedValue([]),
    updateUserNotificationTypes: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../services/meetingMinutes', () => ({
    listMeetingTypeOptions: vi.fn().mockResolvedValue([]),
}))

vi.mock('../../services/organizationInvites', () => ({
    listPendingInvites: vi.fn().mockResolvedValue([]),
    createInvite: vi.fn(),
    revokeInvite: vi.fn().mockResolvedValue(undefined),
    removeMember: vi.fn().mockResolvedValue(undefined),
}))

import { useAuth } from '../../hooks/useAuth'
import { listOrgUsers } from '../../services/telegram'
import { getOrganizationSettings, saveOrganizationSettings } from '../../services/organizationSettings'
import { createInvite, listPendingInvites, removeMember, revokeInvite } from '../../services/organizationInvites'
import SettingsPage from '../SettingsPage.jsx'

beforeEach(() => {
    vi.clearAllMocks()
    listPendingInvites.mockResolvedValue([])
    listOrgUsers.mockResolvedValue([])
    createInvite.mockReset()
    revokeInvite.mockReset().mockResolvedValue(undefined)
    removeMember.mockReset().mockResolvedValue(undefined)
    useAuth.mockReturnValue({
        isConfigured: true,
        isAuthenticated: true,
        loading: false,
        user: { id: 'u1', name: 'Ana Souza', email: 'ana@test.com', organizationId: 'org-1', role: 'admin' },
    })
})

function renderSettings() {
    return render(
        <MemoryRouter>
            <SettingsPage />
        </MemoryRouter>
    )
}

describe('SettingsPage', () => {
    it('renderiza o título da página', () => {
        renderSettings()
        expect(screen.getByText(/configurações/i)).toBeInTheDocument()
    })

    it('não exibe abas ou campos de integração para admin', async () => {
        renderSettings()
        await waitFor(() => {
            expect(screen.getByText('Perfil')).toBeInTheDocument()
            expect(screen.getByText('Usuários')).toBeInTheDocument()
            expect(screen.queryByText(/Google Calendar|Google Drive|Trello/)).not.toBeInTheDocument()
            expect(screen.queryByPlaceholderText(/token|api key/i)).not.toBeInTheDocument()
            expect(saveOrganizationSettings).not.toHaveBeenCalled()
        })
    })

    it('exibe somente a aba Perfil para não-admin', async () => {
        useAuth.mockReturnValue({
            isConfigured: true,
            isAuthenticated: true,
            loading: false,
            user: { id: 'u1', name: 'Paulo', email: 'paulo@test.com', organizationId: 'org-1', role: 'user' },
        })

        renderSettings()
        await waitFor(() => {
            // Não-admin vê conteúdo do perfil diretamente, sem abas de navegação
            expect(screen.getByText(/gerencie seu perfil/i)).toBeInTheDocument()
            expect(screen.queryByText('Usuários')).not.toBeInTheDocument()
            expect(screen.queryByText('Trello')).not.toBeInTheDocument()
            expect(listPendingInvites).not.toHaveBeenCalled()
        })
    })

    it('mostra a organização e o papel do perfil autenticado', async () => {
        useAuth.mockReturnValue({
            isConfigured: true,
            isAuthenticated: true,
            loading: false,
            user: { id: 'u1', name: 'Paulo', email: 'paulo@test.com', organizationId: 'org-1', organizationName: 'Organization B', role: 'user' },
        })

        renderSettings()
        expect(await screen.findByText('Organização: Organization B')).toBeInTheDocument()
        expect(screen.getByText('Usuário')).toBeInTheDocument()
    })

    it('renderiza sem erros', async () => {
        renderSettings()
        await waitFor(() => {
            expect(document.body).toBeInTheDocument()
        })
    })

        it('cria convite e permite copiar o link exibido uma vez', async () => {
            const user = userEvent.setup()
            listPendingInvites.mockResolvedValue([{ id: 'old', email: 'NOVO@test.com', role: 'user', expires_at: '2099-01-01' }])
            createInvite.mockResolvedValue({ id: 'i1', email: 'novo@test.com', role: 'admin', expires_at: '2099-01-01', token: 'safe-token' })
            renderSettings()
            await user.click(screen.getByText('Usuários'))
            await screen.findByText('NOVO@test.com')
            await user.type(screen.getByLabelText('Email do convite'), 'novo@test.com')
            await user.selectOptions(screen.getByLabelText('Papel'), 'admin')
            await user.clear(screen.getByLabelText('Validade (dias)'))
            await user.type(screen.getByLabelText('Validade (dias)'), '14')
            await user.click(screen.getByRole('button', { name: 'Criar convite' }))
            const link = await screen.findByLabelText(/Link do convite/)
            expect(link).toHaveValue(`${window.location.origin}/invite/safe-token`)
            expect(createInvite).toHaveBeenCalledWith('novo@test.com', 'admin', 14)
            expect(screen.queryByText('NOVO@test.com')).not.toBeInTheDocument()
            await user.click(screen.getByRole('button', { name: 'Copiar link' }))
            expect(await navigator.clipboard.readText()).toBe(link.value)
            expect(screen.getByText('novo@test.com')).toBeInTheDocument()
        })

        it('revoga convites e remove membros somente após confirmação', async () => {
            const user = userEvent.setup()
            const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
            listPendingInvites.mockResolvedValue([{ id: 'i1', email: 'pendente@test.com', role: 'user', expires_at: '2099-01-01' }])
            listOrgUsers.mockResolvedValue([
                { id: 'u1', full_name: 'Ana', email: 'ana@test.com', role: 'admin' },
                { id: 'u2', full_name: 'Bia', email: 'bia@test.com', role: 'user' },
            ])
            renderSettings()
            await user.click(screen.getByText('Usuários'))
            await screen.findByText('pendente@test.com')
            expect(screen.queryByRole('button', { name: 'Remover Ana' })).not.toBeInTheDocument()
            await user.click(screen.getByRole('button', { name: /Revogar convite/ }))
            expect(revokeInvite).not.toHaveBeenCalled()
            await user.click(screen.getByRole('button', { name: /Revogar convite/ }))
            await waitFor(() => expect(revokeInvite).toHaveBeenCalledWith('i1'))
            expect(screen.queryByText('pendente@test.com')).not.toBeInTheDocument()
            await user.click(screen.getByRole('button', { name: 'Remover Bia' }))
            await waitFor(() => expect(removeMember).toHaveBeenCalledWith('u2'))
            expect(screen.queryByText('bia@test.com')).not.toBeInTheDocument()
            confirm.mockRestore()
        })

        it('mostra erro sem remover o membro quando a operação falha', async () => {
            const user = userEvent.setup()
            const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
            listOrgUsers.mockResolvedValue([{ id: 'u2', full_name: 'Bia', email: 'bia@test.com', role: 'user' }])
            removeMember.mockRejectedValue(new Error('Não permitido'))
            renderSettings()
            await user.click(screen.getByText('Usuários'))
            await user.click(await screen.findByRole('button', { name: 'Remover Bia' }))
            expect(await screen.findByRole('alert')).toHaveTextContent('Não permitido')
            expect(screen.getByText('bia@test.com')).toBeInTheDocument()
            confirm.mockRestore()
    })

    it('mostra erro ao criar convite sem exibir um link', async () => {
        const user = userEvent.setup()
        createInvite.mockRejectedValue(new Error('Convite já existe'))
        renderSettings()
        await user.click(screen.getByText('Usuários'))
        await screen.findByText('Nenhum convite pendente.')
        await user.type(screen.getByLabelText('Email do convite'), 'novo@test.com')
        await user.click(screen.getByRole('button', { name: 'Criar convite' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('Convite já existe')
        expect(screen.queryByLabelText(/Link do convite/)).not.toBeInTheDocument()
    })
})
