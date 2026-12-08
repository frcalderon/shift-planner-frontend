import { useMemo } from 'react'
import { useAuth } from './AuthContext'
import { toCurrentUser, type CurrentUser } from './user'

export function useCurrentUser(): CurrentUser {
  const { tokenParsed } = useAuth()
  return useMemo(() => toCurrentUser(tokenParsed), [tokenParsed])
}
