import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function ProtectedRoute() {
  const { isAuthenticated, loading, user, logout } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 rounded-2xl bg-white px-5 py-4 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-200">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          Carregando ambiente...
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (!user || !user.isActive || !user.organizationId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
          <h1 className="text-xl font-semibold text-slate-900">
            {!user ? 'Perfil indisponível' : !user.isActive ? 'Conta desativada' : 'Aguardando convite'}
          </h1>
          <p className="mt-3 text-sm text-slate-600">
            {!user
              ? 'Não foi possível carregar seu perfil. Entre novamente ou contate o administrador.'
              : !user.isActive
                ? 'Sua conta está desativada. Contate o administrador.'
                : 'Sua conta ainda não pertence a uma organização. Peça um convite ao administrador e acesse o link recebido.'}
          </p>
          <button type="button" onClick={() => void logout()} className="mt-4 font-semibold text-blue-700">
            Sair
          </button>
        </div>
      </div>
    )
  }

  return <Outlet />
}
