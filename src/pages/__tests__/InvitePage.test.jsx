import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import InvitePage from '../InvitePage'
import { useAuth } from '../../hooks/useAuth'
import { supabase } from '../../lib/supabase'

vi.mock('../../hooks/useAuth', () => ({ useAuth: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }))

const refreshProfile = vi.fn()
function renderPage() {
  render(
    <MemoryRouter initialEntries={['/invite/token-123']}>
      <Routes>
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route path="/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  useAuth.mockReturnValue({ loading: false, isAuthenticated: true, user: { email: 'user@example.com' }, refreshProfile, logout: vi.fn() })
})

describe('InvitePage', () => {
  it('preserva o convite nos links de login e cadastro para visitantes', () => {
    useAuth.mockReturnValue({ loading: false, isAuthenticated: false })
    renderPage()
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/register')
  })

  it('aceita o convite, atualiza o perfil e navega', async () => {
    supabase.rpc.mockResolvedValue({ data: { accepted: true }, error: null })
    refreshProfile.mockResolvedValue({ organizationId: 'org-1' })
    renderPage()
    await screen.findByText('Dashboard')
    expect(supabase.rpc).toHaveBeenCalledWith('accept_invite', { p_token: 'token-123' })
    expect(refreshProfile).toHaveBeenCalledOnce()
    expect(sessionStorage.length).toBe(0)
  })

  it('mostra erro genérico sem expor o erro do servidor', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'secret token-123' } })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Convite inválido')
    expect(screen.getByRole('alert')).not.toHaveTextContent('token-123')
    expect(refreshProfile).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('pending-organization-invite')).toBeNull()
  })

  it('permite descartar um convite pendente e seguir para o dashboard', async () => {
    sessionStorage.setItem('pending-organization-invite', 'token-123')
    supabase.rpc.mockResolvedValue({ error: { message: 'profile unavailable' } })
    renderPage()
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: 'Descartar convite' }))
    expect(sessionStorage.getItem('pending-organization-invite')).toBeNull()
    expect(screen.getByText('Dashboard')).toBeInTheDocument()
  })

  it('repete apenas a atualização de perfil se a aceitação já foi concluída', async () => {
    supabase.rpc.mockResolvedValue({ error: null })
    refreshProfile.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ organizationId: 'org-1' })
    renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar perfil' })).toBeInTheDocument())
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível atualizar seu perfil.')
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar perfil' }))
    await screen.findByText('Dashboard')
    expect(supabase.rpc).toHaveBeenCalledOnce()
  })
})
