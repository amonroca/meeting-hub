import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { useInviteToken } from '../useInviteToken'

function Page() {
  const { token, queryFallback } = useInviteToken()
  const location = useLocation()
  return <div>{JSON.stringify({ token, queryFallback, ...location })}</div>
}

function openPage(entry) {
  return render(<MemoryRouter initialEntries={[entry]}><Page /></MemoryRouter>)
}

function current() {
  return JSON.parse(screen.getByText(/"pathname"/).textContent)
}

beforeEach(() => sessionStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('convite na sessão', () => {
  it('guarda o convite, limpa apenas a query sensível e sobrevive a recarga', () => {
    const page = openPage({
      pathname: '/email-confirmation',
      search: '?other=1&invite=novo%2Btoken&other=2',
      hash: '#access_token=auth',
      state: { email: 'user@example.com' },
    })
    expect(current()).toMatchObject({
      token: 'novo+token', queryFallback: null, search: '?other=1&other=2',
      hash: '#access_token=auth', state: { email: 'user@example.com' },
    })
    page.unmount()
    openPage('/email-confirmation?other=1')
    expect(current()).toMatchObject({ token: 'novo+token', queryFallback: null })
  })

  it('substitui o convite anterior pelo recebido na URL', () => {
    const first = openPage('/login?invite=antigo')
    first.unmount()
    openPage('/register?invite=novo')
    expect(current()).toMatchObject({ token: 'novo', search: '', queryFallback: null })
  })

  it('mantém a query para navegação se o armazenamento falhar', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => { throw new Error('bloqueado') })
    openPage('/login?invite=novo&other=1')
    expect(current()).toMatchObject({
      token: 'novo', queryFallback: 'novo', search: '?invite=novo&other=1',
    })
  })
})
