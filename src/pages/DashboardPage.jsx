import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded'
import { useAuth } from '../hooks/useAuth'
import { listMeetingMinutes } from '../services/meetingMinutes'

function getMonthlyData(minutes) {
  const now = new Date()
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const month = date.toLocaleString('pt-BR', { month: 'short' }).replace('.', '')
    return { key, label: month.charAt(0).toUpperCase() + month.slice(1), atas: 0 }
  })

  for (const minute of minutes) {
    if (!minute.meeting_at) continue
    const date = new Date(minute.meeting_at)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const entry = months.find((month) => month.key === key)
    if (entry) entry.atas += 1
  }
  return months
}

function BarTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="font-semibold text-slate-900">{label}</p>
      <p className="text-blue-600">{payload[0].value} ata{payload[0].value !== 1 ? 's' : ''}</p>
    </div>
  )
}

export default function DashboardPage() {
  const { isConfigured } = useAuth()
  const [minutes, setMinutes] = useState([])
  const [loading, setLoading] = useState(isConfigured)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isConfigured) {
      setMinutes([])
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)
    listMeetingMinutes()
      .then((data) => {
        if (active) setMinutes(data)
      })
      .catch((err) => {
        if (active) setError(err.message || 'Não foi possível carregar o dashboard.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [isConfigured])

  const monthlyData = useMemo(() => getMonthlyData(minutes), [minutes])

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-blue-700 to-blue-500 px-6 py-6 shadow-lg">
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="mt-1 text-sm text-blue-100">Visão geral das atas geradas.</p>
      </div>

      {!isConfigured && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Configure o Supabase para visualizar as atas.
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border-l-4 border-emerald-500 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-medium text-slate-500">Atas geradas</p>
          <span className="rounded-xl bg-emerald-50 p-1.5 text-emerald-600">
            <DescriptionRoundedIcon fontSize="small" />
          </span>
        </div>
        <p className="mt-3 text-4xl font-bold tracking-tight text-slate-900">
          {loading ? '—' : minutes.length}
        </p>
      </div>

      <div className="min-w-0 overflow-hidden rounded-lg bg-white p-4 shadow-md">
        <h2 className="text-lg font-semibold text-slate-900">Atas por mês</h2>
        <p className="mb-4 text-sm text-slate-500">Últimos 6 meses</p>
        {loading ? (
          <div className="flex h-52 items-center justify-center text-sm text-slate-400">Carregando...</div>
        ) : (
          <ResponsiveContainer width="100%" height={208}>
            <BarChart data={monthlyData} barSize={36} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={32} />
              <Tooltip content={<BarTooltip />} cursor={{ fill: '#f8fafc', radius: 8 }} />
              <Bar dataKey="atas" fill="#2563eb" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
