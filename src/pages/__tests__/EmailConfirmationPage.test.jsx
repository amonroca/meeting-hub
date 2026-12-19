import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../hooks/useAuth', () => ({
    useAuth: vi.fn(),
}))

import { useAuth } from '../../hooks/useAuth'
import EmailConfirmationPage from '../EmailConfirmationPage.jsx'
import LoginPage from '../LoginPage.jsx'

beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    vi.useFakeTimers()
})

afterEach(() => {
    vi.useRealTimers()
})

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/email-confirmation']}>
            <EmailConfirmationPage />
        </MemoryRouter>
    )
}

describe('EmailConfirmationPage', () => {
    it('exibe mensagem de confirmação pendente quando não autenticado', () => {
        useAuth.mockReturnValue({ isAuthenticated: false, loading: false })
        renderPage()
        expect(screen.getByText(/confirme seu e-mail/i)).toBeInTheDocument()
    })

    it('exibe mensagem de sucesso quando autenticado', () => {
        useAuth.mockReturnValue({ isAuthenticated: true, loading: false })
        renderPage()
        expect(screen.getByText(/confirmado com sucesso/i)).toBeInTheDocument()
    })

    it('não trava durante loading', () => {
        useAuth.mockReturnValue({ isAuthenticated: false, loading: true })
        renderPage() // não deve lançar erro
    })

    it('retorna ao convite após confirmação em outra aba', () => {
        useAuth.mockReturnValue({ isAuthenticated: true, loading: false })
        render(
            <MemoryRouter initialEntries={['/email-confirmation?invite=token-123']}>
                <Routes>
                    <Route path="/email-confirmation" element={<EmailConfirmationPage />} />
                    <Route path="/invite/:token" element={<div>Convite retornado</div>} />
                </Routes>
            </MemoryRouter>
        )
        act(() => { vi.advanceTimersByTime(10000) })
        expect(screen.getByText('Convite retornado')).toBeInTheDocument()
    })

    it('recupera o convite do link de e-mail em uma sessão nova mesmo sem autenticação', () => {
        useAuth.mockReturnValue({ isAuthenticated: false, loading: false })
        function Location() {
            const location = useLocation()
            return <span data-testid="location">{location.search}{location.hash}</span>
        }
        render(
            <MemoryRouter initialEntries={['/email-confirmation?invite=token-123&extra=1#confirmation']}>
                <EmailConfirmationPage /><Location />
            </MemoryRouter>
        )
        expect(screen.getByTestId('location')).toHaveTextContent('?extra=1#confirmation')
        expect(screen.getByRole('link', { name: /ir para o login/i })).toHaveAttribute('href', '/login')
        expect(sessionStorage.getItem('pending-organization-invite')).toBe('token-123')
    })

    it('em outra aba sem sessão, mantém o convite até o login e o aceite', async () => {
        const login = vi.fn().mockResolvedValue({})
        useAuth.mockReturnValue({ isAuthenticated: false, loading: false, isConfigured: true, login })
        render(
            <MemoryRouter initialEntries={['/email-confirmation?invite=token-123']}>
                <Routes>
                    <Route path="/email-confirmation" element={<EmailConfirmationPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/invite/:token" element={<div>Convite retornado</div>} />
                </Routes>
            </MemoryRouter>
        )
        fireEvent.click(screen.getByRole('link', { name: /ir para o login/i }))
        fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'user@example.com' } })
        fireEvent.change(screen.getByLabelText(/senha/i), { target: { value: 'senha123' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /entrar/i })) })
        expect(login).toHaveBeenCalledWith('user@example.com', 'senha123')
        expect(screen.getByText('Convite retornado')).toBeInTheDocument()
    })
})
