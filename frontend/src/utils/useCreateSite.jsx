import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import CreateSiteWizard from '../components/dashboard/CreateSiteWizard.jsx'
import StudioIcon from '../components/dashboard/StudioIcon.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useAuthStore } from '../store/authStore.js'
import { GUEST_SITE_LIMIT, useGuestGate } from './useGuestGate.jsx'

// "New site" as Home and My sites offer it: the wizard, or for a guest at the
// limit the reason an account is needed. `dialogs` goes at the end of the page.
export function useCreateSite(siteCount) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const { gate: guestGate, dialog: guestDialog } = useGuestGate()
  const [open, setOpen] = useState(false)
  const [origin, setOrigin] = useState(null)

  function openCreate(event) {
    if (user?.is_guest && siteCount >= GUEST_SITE_LIMIT && guestGate('limit')) return
    setOrigin(event.currentTarget)
    setOpen(true)
  }

  const createButton = (label = t('New site')) => (
    <button
      type="button"
      className="st-btn st-primary st-make studio-create-trigger"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={openCreate}
    >
      <StudioIcon name="plus" size={17} /><span>{label}</span>
    </button>
  )

  const dialogs = (
    <>
      <CreateSiteWizard
        open={open}
        origin={origin}
        onClose={() => setOpen(false)}
        onCreated={(site) => navigate(`/editor/${site.id}`)}
      />
      {guestDialog}
    </>
  )

  return { createButton, guestGate, dialogs }
}
