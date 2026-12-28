import { useNavigate } from 'react-router-dom'
import { useAuthStore, useIsGuest } from '../store/authStore.js'
import { useLanguage } from '../i18n/useLanguage.js'

// Signs the account out, after a warning for a guest: a guest session has no
// password to come back with.
export function useLogOut() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const isGuest = useIsGuest()
  const logout = useAuthStore((state) => state.logout)
  return () => {
    if (isGuest && !window.confirm(t('Signing out of a guest session cannot be undone: there is no password to come back with, and what you made stays behind. Create an account first?'))) return
    logout()
    navigate('/login')
  }
}
