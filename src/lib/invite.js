const STORAGE_KEY = 'pending-organization-invite'

export function readInviteToken() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function saveInviteToken(token) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, token)
    return window.sessionStorage.getItem(STORAGE_KEY) === token
  } catch {
    return false
  }
}

export function clearInviteToken(token) {
  try {
    if (token === undefined || window.sessionStorage.getItem(STORAGE_KEY) === token) {
      window.sessionStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // O armazenamento pode estar indisponível.
  }
}

export function invitePath(token) {
  return token ? `/invite/${encodeURIComponent(token)}` : '/dashboard'
}

export function authPath(path, token) {
  return token ? `${path}?${new URLSearchParams({ invite: token })}` : path
}
