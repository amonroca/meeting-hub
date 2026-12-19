import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { authPath, clearInviteToken } from '../lib/invite'
import { useInviteToken } from '../hooks/useInviteToken'
import { supabase } from '../lib/supabase'

const acceptedInviteStorageKey = 'accepted-organization-invite'

export default function InvitePage() {
  const { token } = useParams()
  const { queryFallback } = useInviteToken(token)
  const { isAuthenticated, loading, user, logout, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [acceptedToken, setAcceptedToken] = useState(null)
  const [inviteDetails, setInviteDetails] = useState(null)
  const [acceptedDetails, setAcceptedDetails] = useState(null)
  const [inviteLoading, setInviteLoading] = useState(true)
  const [error, setError] = useState('')
  const accepted = acceptedToken === token

  useEffect(() => {
    if (!isAuthenticated || !user?.id) return
    try {
      const marker = JSON.parse(sessionStorage.getItem(acceptedInviteStorageKey) || 'null')
      if (
        marker?.userId === user.id
        && marker.organizationId
        && Date.now() - marker.savedAt < 24 * 60 * 60 * 1000
        && (!user.organizationId || user.organizationId === marker.organizationId)
      ) {
        setAcceptedToken(token)
        if (user.organizationId === marker.organizationId) {
          setAcceptedDetails({ organizationName: user.organizationName, role: user.role })
        }
      } else if (marker) {
        sessionStorage.removeItem(acceptedInviteStorageKey)
      }
    } catch {
      sessionStorage.removeItem(acceptedInviteStorageKey)
    }
  }, [isAuthenticated, token, user?.id, user?.organizationId, user?.organizationName, user?.role])

  useEffect(() => {
    let active = true
    setInviteLoading(true)
    if (!supabase) {
      setInviteLoading(false)
      return undefined
    }

    supabase.rpc('get_invite_details', { p_token: token }).then(({ data, error: inviteError }) => {
      if (!active) return
      setInviteDetails(inviteError ? null : data)
      setInviteLoading(false)
    }).catch(() => {
      if (!active) return
      setInviteDetails(null)
      setInviteLoading(false)
    })

    return () => {
      active = false
    }
  }, [token])

  const acceptInvite = useCallback(async () => {
    setSubmitting(true)
    setError('')
    let inviteAccepted = accepted
    try {
      if (!accepted) {
        if (!supabase) throw new Error('unavailable')
        const { data: acceptance, error: rpcError } = await supabase.rpc('accept_invite', { p_token: token })
        if (rpcError) {
          clearInviteToken(token)
          if (rpcError.message?.includes('already associated')) {
            setError('Sua conta já pertence a uma organização.')
          } else {
            setError('Convite inválido, expirado, revogado, já utilizado ou incompatível com esta conta.')
          }
          return
        }
        inviteAccepted = true
        setAcceptedToken(token)
        if (user?.id && acceptance?.organization_id) {
          sessionStorage.setItem(acceptedInviteStorageKey, JSON.stringify({
            userId: user.id,
            organizationId: acceptance.organization_id,
            savedAt: Date.now(),
          }))
        }
        clearInviteToken(token)
      }

      const profile = await refreshProfile()
      if (!profile?.organizationId) throw new Error('profile unavailable')
      setAcceptedDetails({
        organizationName: profile.organizationName,
        role: profile.role,
      })
    } catch {
      setError(inviteAccepted
        ? 'Não foi possível atualizar seu perfil. Tente novamente.'
        : 'Não foi possível concluir o convite. Se ele já foi aceito, atualize seu perfil novamente.')
    } finally {
      setSubmitting(false)
    }
  }, [accepted, refreshProfile, token])

  const discardInvite = () => {
    clearInviteToken(token)
    navigate('/dashboard', { replace: true })
  }

  const continueToDashboard = () => {
    sessionStorage.removeItem(acceptedInviteStorageKey)
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-bold text-slate-900">Convite para organização</h1>
        {inviteLoading ? (
          <p className="mt-4 text-slate-600">Validando convite...</p>
        ) : inviteDetails && !acceptedDetails ? (
          <dl className="mt-4 space-y-1 text-sm text-slate-700">
            <div><dt className="inline font-semibold">Organização: </dt><dd className="inline">{inviteDetails.organization_name}</dd></div>
            <div><dt className="inline font-semibold">Papel: </dt><dd className="inline">{inviteDetails.role === 'admin' ? 'Administrador' : 'Usuário'}</dd></div>
          </dl>
        ) : !accepted && !acceptedDetails ? (
          <p role="alert" className="mt-4 text-sm text-red-700">Convite inválido, expirado, revogado ou já utilizado.</p>
        ) : accepted && !acceptedDetails ? (
          <p role="status" className="mt-4 text-sm text-slate-600">Convite aceito. Atualize seu perfil para continuar.</p>
        ) : null}
        {acceptedDetails && (
          <div role="status" className="mt-4 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">
            <p className="font-semibold">Convite aceito.</p>
            <p>Organização: {acceptedDetails.organizationName || 'Organização vinculada'}</p>
            <p>Papel: {acceptedDetails.role === 'admin' ? 'Administrador' : 'Usuário'}</p>
          </div>
        )}
        {loading ? (
          <p className="mt-4 text-slate-600">Carregando sessão...</p>
        ) : !isAuthenticated ? (
          <>
            <p className="mt-4 text-slate-600">Entre ou crie uma conta com o e-mail que recebeu o convite.</p>
            <div className="mt-6 flex gap-4">
              <Link className="font-semibold text-blue-700" to={authPath('/login', queryFallback)}>Entrar</Link>
              <Link className="font-semibold text-blue-700" to={authPath('/register', queryFallback)}>Criar conta</Link>
            </div>
          </>
        ) : acceptedDetails ? (
          <button type="button" onClick={continueToDashboard} className="mt-6 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white">
            Continuar
          </button>
        ) : (
          <>
            <p className="mt-4 text-slate-600">Conectado como {user?.email}.</p>
            {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
            <button type="button" disabled={submitting || inviteLoading || (!accepted && !inviteDetails)} onClick={acceptInvite} className="mt-6 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-60">
              {submitting ? 'Aceitando convite...' : accepted ? 'Atualizar perfil' : 'Aceitar convite'}
            </button>
            {error && (
              <button type="button" onClick={discardInvite} className="ml-4 font-semibold text-blue-700">
                Descartar convite
              </button>
            )}
            {!accepted && (
              <button type="button" onClick={() => void logout()} className="ml-4 font-semibold text-blue-700">
                Trocar de conta
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
