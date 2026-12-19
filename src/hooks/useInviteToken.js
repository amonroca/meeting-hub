import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { readInviteToken, saveInviteToken } from '../lib/invite'

export function useInviteToken(pathToken) {
  const location = useLocation()
  const navigate = useNavigate()
  const queryToken = new URLSearchParams(location.search).get('invite')
  const [storedToken, setStoredToken] = useState(readInviteToken)
  const [fallbackToken, setFallbackToken] = useState(null)
  const token = pathToken || queryToken || storedToken

  useEffect(() => {
    const incomingToken = pathToken || queryToken
    if (!incomingToken) return
    if (!saveInviteToken(incomingToken)) {
      setFallbackToken(incomingToken)
      return
    }

    setFallbackToken(null)
    setStoredToken(incomingToken)
    if (queryToken) {
      const params = new URLSearchParams(location.search)
      params.delete('invite')
      const search = params.toString()
      navigate({
        pathname: location.pathname,
        search: search ? `?${search}` : '',
        hash: location.hash,
      }, { replace: true, state: location.state })
    }
  }, [pathToken, queryToken, location.pathname, location.search, location.hash, location.state, navigate])

  return { token, queryFallback: fallbackToken || (token && token !== storedToken ? token : null) }
}
