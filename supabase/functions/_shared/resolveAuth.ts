// Lógica pura de autenticação/autorização das Edge Functions (sem dependências de Deno),
// para poder ser testada com vitest. O wrapper com Supabase está em ./auth.ts.

export interface AuthUser {
    id: string
}

export interface AuthProfile {
    organization_id: string | null
    role?: string | null
    is_active?: boolean | null
}

export interface AuthDeps {
    serviceRoleKey?: string
    getUser: (jwt: string) => Promise<AuthUser | null>
    getProfile: (userId: string) => Promise<AuthProfile | null>
}

export type AuthResult =
    | { ok: true; service: false; user: AuthUser; organizationId: string; role: string | null }
    | { ok: false; status: 401 | 403; error: string }

export function safeEqual(a: string, b: string): boolean {
    const enc = new TextEncoder()
    const x = enc.encode(a)
    const y = enc.encode(b)
    let diff = x.length ^ y.length
    const len = Math.max(x.length, y.length)
    for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
    return diff === 0
}

export function extractBearer(authorization: string | null | undefined): string | null {
    const match = /^Bearer\s+(\S+)$/i.exec((authorization ?? '').trim())
    return match ? match[1] : null
}

/**
 * Valida um segredo compartilhado (ex.: x-cron-secret, X-Telegram-Bot-Api-Secret-Token).
 * Ausente, vazio ou divergente → false. Segredo esperado não configurado → false.
 */
export function checkSharedSecret(received: string | null | undefined, expected: string | null | undefined): boolean {
    if (!expected || !received) return false
    return safeEqual(received, expected)
}

/**
 * @param authorization header Authorization recebido
 * @param bodyOrganizationId organizationId vindo do corpo (opcional); nunca é fonte de verdade
 */
export async function resolveAuth(
    authorization: string | null | undefined,
    bodyOrganizationId: string | null | undefined,
    deps: AuthDeps,
): Promise<AuthResult> {
    const jwt = extractBearer(authorization)
    if (!jwt) return { ok: false, status: 401, error: 'Autenticação necessária.' }

    // A chave de serviço nunca é uma credencial de entrada de uma Edge Function.
    if (deps.serviceRoleKey && safeEqual(jwt, deps.serviceRoleKey)) {
        return { ok: false, status: 401, error: 'Sessão inválida ou expirada.' }
    }

    let user: AuthUser | null = null
    try {
        user = await deps.getUser(jwt)
    } catch {
        user = null
    }
    if (!user) return { ok: false, status: 401, error: 'Sessão inválida ou expirada.' }

    let profile: AuthProfile | null = null
    try {
        profile = await deps.getProfile(user.id)
    } catch {
        profile = null
    }
    if (!profile || profile.is_active === false || !profile.organization_id) {
        return { ok: false, status: 403, error: 'Usuário sem acesso.' }
    }

    if (bodyOrganizationId !== undefined && bodyOrganizationId !== null && bodyOrganizationId !== profile.organization_id) {
        return { ok: false, status: 403, error: 'Acesso negado a esta organização.' }
    }

    return { ok: true, service: false, user, organizationId: profile.organization_id, role: profile.role ?? null }
}
