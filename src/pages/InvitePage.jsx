import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { authPath, clearInviteToken } from '../lib/invite'
import { useInviteToken } from '../hooks/useInviteToken'
import { supabase } from '../lib/supabase'

export default function InvitePage() {
  const { token } = useParams()
  const { queryFallback } = useInviteToken(token)
  const { isAuthenticated, loading, user, logout, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [acceptedToken, setAcceptedToken] = useState(null)
  const [error, setError] = useState('')
  const started = useRef(null)
  const accepted = acceptedToken === token

  const acceptInvite = useCallback(async () => {
    setSubmitting(true)
    setError('')
    let inviteAccepted = accepted
    try {
      if (!accepted) {
        if (!supabase) throw new Error('unavailable')
        const { error: rpcError } = await supabase.rpc('accept_invite', { p_token: token })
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
        clearInviteToken(token)
      }

      const profile = await refreshProfile()
      if (!profile?.organizationId) throw new Error('profile unavailable')
      navigate('/dashboard', { replace: true })
    } catch {
      setError(inviteAccepted
        ? 'Não foi possível atualizar seu perfil. Tente novamente.'
        : 'Não foi possível concluir o convite. Se ele já foi aceito, atualize seu perfil novamente.')
    } finally {
      setSubmitting(false)
    }
  }, [accepted, navigate, refreshProfile, token])

  useEffect(() => {
    if (!loading && isAuthenticated && started.current !== token) {
      started.current = token
      void acceptInvite()
    }
  }, [acceptInvite, loading, isAuthenticated, token])

  const discardInvite = () => {
    clearInviteToken(token)
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-bold text-slate-900">Convite para organização</h1>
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
        ) : (
          <>
            <p className="mt-4 text-slate-600">Conectado como {user?.email}.</p>
            {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
            <button type="button" disabled={submitting} onClick={acceptInvite} className="mt-6 rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-60">
              {submitting ? 'Aceitando convite...' : accepted ? 'Atualizar perfil' : 'Tentar novamente'}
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
