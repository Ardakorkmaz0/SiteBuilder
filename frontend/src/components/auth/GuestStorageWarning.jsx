import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useIsGuest } from '../../store/authStore.js'
import { RISK_MESSAGE, useStorageRisk } from '../../utils/storageRisk.js'
import { useLanguage } from '../../i18n/useLanguage.js'

// Dismissal is remembered per browser. If that browser then clears its
// storage, the warning comes back — which is the warning being right.
const DISMISSED = 'pwb_storage_risk_seen'

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISSED) === '1'
  } catch {
    return false
  }
}

// What a guest is told above their sites: that the work lives in this browser
// only and, in a browser that clears site data, that it can disappear. The
// second one says what to do, not just what might go wrong, and can be waved
// away; the plain line stays until there is an account.
export default function GuestStorageWarning() {
  const { t } = useLanguage()
  const isGuest = useIsGuest()
  const risk = useStorageRisk()
  const [dismissed, setDismissed] = useState(wasDismissed)

  if (!isGuest) return null
  const risky = risk.risky && !dismissed

  function dismiss() {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISSED, '1')
    } catch {
      /* a browser that refuses storage is the one being warned about */
    }
  }

  return (
    <div role={risky ? 'alert' : undefined} className={risky ? 'st-guest-banner st-notice-warning' : 'st-guest-banner'}>
      <span>
        {risky ? (
          <><strong>{t('Your work could disappear from this browser.')}</strong> {t(RISK_MESSAGE[risk.reason])}</>
        ) : t('You are browsing as a guest: your work lives in this browser only. Create an account to publish it and to reach it from anywhere.')}
      </span>
      <Link to="/register" className="st-btn st-outline">{t('Create my account')}</Link>
      {risky && (
        <button type="button" className="st-iconbtn" aria-label={t('Dismiss')} onClick={dismiss}>×</button>
      )}
    </div>
  )
}
