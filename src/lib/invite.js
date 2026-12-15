export function invitePath(token) {
  return token ? `/invite/${encodeURIComponent(token)}` : '/dashboard'
}

export function authPath(path, token) {
  return token ? `${path}?${new URLSearchParams({ invite: token })}` : path
}
