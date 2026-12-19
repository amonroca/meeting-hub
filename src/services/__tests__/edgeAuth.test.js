import { describe, it, expect, vi } from 'vitest'
import {
  resolveAuth,
  checkSharedSecret,
  extractBearer,
} from '../../../supabase/functions/_shared/resolveAuth.ts'

const SERVICE_KEY = 'fake-service-key'

function makeDeps(overrides = {}) {
  return {
    serviceRoleKey: SERVICE_KEY,
    getUser: vi.fn(async (jwt) => (jwt === 'valid-jwt' ? { id: 'user-1' } : null)),
    getProfile: vi.fn(async () => ({ organization_id: 'org-1', role: 'secretary', is_active: true })),
    ...overrides,
  }
}

describe('resolveAuth', () => {
  it('retorna 401 sem header Authorization', async () => {
    const result = await resolveAuth(null, 'org-1', makeDeps())
    expect(result).toMatchObject({ ok: false, status: 401 })
  })

  it('retorna 401 com header malformado', async () => {
    const result = await resolveAuth('Basic abc', 'org-1', makeDeps())
    expect(result).toMatchObject({ ok: false, status: 401 })
  })

  it('retorna 401 com JWT inválido', async () => {
    const result = await resolveAuth('Bearer bad-jwt', 'org-1', makeDeps())
    expect(result).toMatchObject({ ok: false, status: 401 })
  })

  it('retorna 401 quando a validação do JWT lança erro', async () => {
    const deps = makeDeps({ getUser: vi.fn(async () => { throw new Error('boom') }) })
    const result = await resolveAuth('Bearer valid-jwt', null, deps)
    expect(result).toMatchObject({ ok: false, status: 401 })
  })

  it('retorna 403 sem perfil', async () => {
    const deps = makeDeps({ getProfile: vi.fn(async () => null) })
    const result = await resolveAuth('Bearer valid-jwt', null, deps)
    expect(result).toMatchObject({ ok: false, status: 403 })
  })

  it('retorna 403 se o perfil não puder ser consultado', async () => {
    const deps = makeDeps({
      getUser: vi.fn(async () => ({ id: 'user-1' })),
      getProfile: vi.fn(async () => { throw new Error('database unavailable') }),
    })
    const result = await resolveAuth('Bearer ' + 'valid-jwt', null, deps)
    expect(result).toMatchObject({ ok: false, status: 403 })
  })

  it('retorna 403 para usuário sem organização', async () => {
    const deps = makeDeps({
      getUser: vi.fn(async () => ({ id: 'user-1' })),
      getProfile: vi.fn(async () => ({ organization_id: null, is_active: true })),
    })
    const result = await resolveAuth('Bearer ' + 'valid-jwt', null, deps)
    expect(result).toMatchObject({ ok: false, status: 403 })
  })

  it('retorna 403 para usuário inativo', async () => {
    const deps = makeDeps({ getProfile: vi.fn(async () => ({ organization_id: 'org-1', is_active: false })) })
    const result = await resolveAuth('Bearer valid-jwt', null, deps)
    expect(result).toMatchObject({ ok: false, status: 403 })
  })

  it('retorna 403 quando o organizationId do corpo é de outra organização', async () => {
    const result = await resolveAuth('Bearer valid-jwt', 'org-2', makeDeps())
    expect(result).toMatchObject({ ok: false, status: 403 })
  })

  it('retorna 403 quando o organizationId informado está vazio', async () => {
    const result = await resolveAuth('Bearer ' + 'valid-jwt', '', makeDeps())
    expect(result).toMatchObject({ ok: false, status: 403 })
  })

  it('caminho feliz: usa a organização do perfil', async () => {
    const result = await resolveAuth('Bearer valid-jwt', 'org-1', makeDeps())
    expect(result).toMatchObject({ ok: true, service: false, organizationId: 'org-1', role: 'secretary' })
  })

  it('caminho feliz sem organizationId no corpo usa a do perfil', async () => {
    const result = await resolveAuth('Bearer valid-jwt', undefined, makeDeps())
    expect(result).toMatchObject({ ok: true, organizationId: 'org-1' })
  })

  it('rejeita a service_role key do ambiente como credencial de entrada', async () => {
    const result = await resolveAuth('Bearer ' + SERVICE_KEY, 'org-9', makeDeps())
    expect(result).toMatchObject({ ok: false, status: 401 })
  })

  it('não aceita um token qualquer como credencial de serviço', async () => {
    const result = await resolveAuth('Bearer some-other-token', 'org-9', makeDeps())
    expect(result).toMatchObject({ ok: false, status: 401 })
  })

  it('não trata como serviço quando a service key do ambiente está ausente', async () => {
    const result = await resolveAuth('Bearer ' + 'x', 'org-1', makeDeps({ serviceRoleKey: '' }))
    expect(result).toMatchObject({ ok: false, status: 401 })
  })
})

describe('checkSharedSecret (secret_token do webhook e x-cron-secret)', () => {
  it('aceita segredo igual', () => {
    expect(checkSharedSecret('abc', 'abc')).toBe(true)
  })

  it('rejeita ausente, divergente ou segredo esperado não configurado', () => {
    expect(checkSharedSecret(null, 'abc')).toBe(false)
    expect(checkSharedSecret('', 'abc')).toBe(false)
    expect(checkSharedSecret('abd', 'abc')).toBe(false)
    expect(checkSharedSecret('abc', 'abcd')).toBe(false)
    expect(checkSharedSecret('abc', undefined)).toBe(false)
    expect(checkSharedSecret('', '')).toBe(false)
  })
})

describe('extractBearer', () => {
  it('extrai o token', () => {
    expect(extractBearer('Bearer tok')).toBe('tok')
    expect(extractBearer('bearer   tok')).toBe('tok')
    expect(extractBearer('Bearer')).toBeNull()
    expect(extractBearer(undefined)).toBeNull()
  })
})
