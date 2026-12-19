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
  useAuth.mockReturnValue({ loading: false, isAuthenticated: true, user: { id: 'user-1', email: 'user@example.com' }, refreshProfile, logout: vi.fn() })
  supabase.rpc.mockImplementation((name) => Promise.resolve(
    name === 'get_invite_details'
      ? { data: { organization_name: 'Organization B', role: 'admin' }, error: null }
      : { data: { accepted: true, organization_id: 'org-1', role: 'admin' }, error: null },
  ))
})

describe('InvitePage', () => {
  it('preserva o convite nos links de login e cadastro para visitantes', () => {
    useAuth.mockReturnValue({ loading: false, isAuthenticated: false })
    renderPage()
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/register')
  })

  it('mostra organização e papel antes e depois do aceite', async () => {
    refreshProfile.mockResolvedValue({ organizationId: 'org-1', organizationName: 'Organization B', role: 'admin' })
    renderPage()
    expect(await screen.findByText('Organization B')).toBeInTheDocument()
    expect(screen.getByText('Administrador')).toBeInTheDocument()
    expect(refreshProfile).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Administrador')
    expect(supabase.rpc).toHaveBeenCalledWith('accept_invite', { p_token: 'token-123' })
    expect(refreshProfile).toHaveBeenCalledOnce()
    expect(sessionStorage.getItem('pending-organization-invite')).toBeNull()
    expect(JSON.parse(sessionStorage.getItem('accepted-organization-invite'))).toMatchObject({
      userId: 'user-1',
      organizationId: 'org-1',
    })
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Dashboard')).toBeInTheDocument()
  })

  it('mostra erro genérico sem expor o erro do servidor', async () => {
    supabase.rpc.mockImplementation((name) => Promise.resolve(
      name === 'get_invite_details'
        ? { data: { organization_name: 'Organization B', role: 'admin' }, error: null }
        : { error: { message: 'secret token-123' } },
    ))
    renderPage()
    await screen.findByText('Organization B')
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Convite inválido')
    expect(screen.getByRole('alert')).not.toHaveTextContent('token-123')
    expect(refreshProfile).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('pending-organization-invite')).toBeNull()
  })

  it('permite descartar um convite pendente e seguir para o dashboard', async () => {
    sessionStorage.setItem('pending-organization-invite', 'token-123')
    supabase.rpc.mockImplementation((name) => Promise.resolve(
      name === 'get_invite_details'
        ? { data: { organization_name: 'Organization B', role: 'user' }, error: null }
        : { error: { message: 'profile unavailable' } },
    ))
    renderPage()
    await screen.findByText('Organization B')
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }))
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: 'Descartar convite' }))
    expect(sessionStorage.getItem('pending-organization-invite')).toBeNull()
    expect(screen.getByText('Dashboard')).toBeInTheDocument()
  })

  it('repete apenas a atualização de perfil se a aceitação já foi concluída', async () => {
    refreshProfile.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ organizationId: 'org-1', organizationName: 'Organization B', role: 'user' })
    renderPage()
    await screen.findByText('Organization B')
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar perfil' })).toBeInTheDocument())
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível atualizar seu perfil.')
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar perfil' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Organização: Organization B')
    expect(supabase.rpc).toHaveBeenCalledWith('accept_invite', { p_token: 'token-123' })
    expect(supabase.rpc).toHaveBeenCalledWith('get_invite_details', { p_token: 'token-123' })
  })

  it('recupera o aceite após recarregar a tela sem reusar o convite', async () => {
    sessionStorage.setItem('accepted-organization-invite', JSON.stringify({
      userId: 'user-1',
      organizationId: 'org-1',
      savedAt: Date.now(),
    }))
    useAuth.mockReturnValue({
      loading: false,
      isAuthenticated: true,
      user: { id: 'user-1', organizationId: 'org-1', organizationName: 'Organization B', role: 'admin' },
      refreshProfile,
      logout: vi.fn(),
    })
    supabase.rpc.mockResolvedValue({ data: null, error: new Error('invite already used') })

    renderPage()

    expect(await screen.findByRole('status')).toHaveTextContent('Convite aceito.')
    expect(screen.getByRole('status')).toHaveTextContent('Organization B')
    expect(supabase.rpc).toHaveBeenCalledWith('get_invite_details', { p_token: 'token-123' })
    expect(supabase.rpc).not.toHaveBeenCalledWith('accept_invite', expect.anything())
  })
})
