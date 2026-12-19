export const isGoogleCalendarConfigured = false

const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/

export const stakePresidencyInterviewerOptions = [
  { value: 'presidente_estaca_sidney_ataide', label: 'Presidente da Estaca - Sidney Ataíde' },
  { value: 'primeiro_conselheiro_rodrigo_pinheiro', label: 'Primeiro Conselheiro - Rodrigo Pinheiro' },
  { value: 'segundo_conselheiro_denilson_rodrigues', label: 'Segundo Conselheiro - Denilson Rodrigues' },
]

export const interviewNatureOptions = [
  { value: 'renovacao_recomendacao_templo', label: 'Renovação de Recomendação para o templo' },
  { value: 'primeira_recomendacao_templo', label: 'Primeira Recomendação para o templo' },
  { value: 'entrevista_missao_tempo_integral', label: 'Entrevista para missão de tempo integral' },
  { value: 'entrevista_missao_servico', label: 'Entrevista para missão de serviço' },
  { value: 'entrevista_para_chamado', label: 'Entrevista para chamado' },
  { value: 'outros', label: 'Outros' },
]

export const interviewModeOptions = [
  { value: 'presencial', label: 'Presencial' },
  { value: 'online', label: 'On-line' },
]

export function parseCalendarDate(value) {
  if (!value) return null
  if (value instanceof Date) return value

  if (typeof value === 'string' && dateOnlyPattern.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    return new Date(year, month - 1, day, 12, 0, 0, 0)
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function formatCalendarDate(value, isAllDay = false) {
  const parsed = parseCalendarDate(value)
  if (!parsed) return 'Sem data'
  return new Intl.DateTimeFormat(
    'pt-BR',
    isAllDay ? { dateStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' },
  ).format(parsed)
}

export function isCalendarDateToday(value) {
  const parsed = parseCalendarDate(value)
  if (!parsed) return false

  const today = new Date()
  return parsed.getFullYear() === today.getFullYear()
    && parsed.getMonth() === today.getMonth()
    && parsed.getDate() === today.getDate()
}

export async function listGoogleCalendarEvents() {
  return []
}

export async function createGoogleCalendarEvent() {
  throw new Error('Google Calendar não configurado.')
}

export async function updateGoogleCalendarEvent() {
  throw new Error('Google Calendar não configurado.')
}

export async function cancelGoogleCalendarEvent() {
  throw new Error('Google Calendar não configurado.')
}
