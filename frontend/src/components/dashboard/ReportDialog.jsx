import { useState } from 'react'
import { useLanguage } from '../../i18n/useLanguage.js'
import { apiError } from '../../utils/errors.js'
import StudioDialog from './StudioDialog.jsx'

// One vocabulary for a site and for a block, so a moderator reading the queue
// does not have to learn two.
const REASONS = [
  ['spam', 'Spam or misleading'],
  ['inappropriate', 'Inappropriate or offensive'],
  ['copyright', 'Copyright or impersonation'],
  ['malware', 'Malicious or phishing'],
  ['other', 'Other'],
]

// Mount it to open it, so a second report starts on a blank form rather than
// on the last one's "thanks". `send(reason, detail)` files the report.
export default function ReportDialog({ title, about, thanks, origin, send, onClose }) {
  const { t } = useLanguage()
  const [reason, setReason] = useState('spam')
  const [detail, setDetail] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await send(reason, detail.trim())
      setDone(true)
    } catch (failure) {
      setError(apiError(failure, t('Could not submit the report.')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <StudioDialog title={title} origin={origin} disabled={busy} onClose={onClose}>
      {(requestClose) => (done ? (
        <>
          <p role="status">{thanks}</p>
          <div className="st-formend">
            <button type="button" autoFocus className="st-btn st-primary" onClick={requestClose}>{t('Done')}</button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          {about && <p className="st-dialog-about">{about}</p>}
          <label className="st-formlabel">
            {t('Reason')}
            {/* Focus comes here, so the dialog is where the keyboard is. */}
            <select autoFocus value={reason} onChange={(event) => setReason(event.target.value)}>
              {REASONS.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
            </select>
          </label>
          <label className="st-formlabel">
            {t('Details (optional)')}
            <textarea
              rows={3}
              maxLength={500}
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              placeholder={t('Anything that helps us review it faster.')}
            />
          </label>
          {error && <p role="alert" className="st-field-error">{error}</p>}
          <div className="st-formend">
            <button type="button" className="st-btn st-outline st-quiet" disabled={busy} onClick={requestClose}>{t('Cancel')}</button>
            <button type="submit" className="st-btn st-primary" disabled={busy}>{busy ? t('Submitting…') : t('Submit report')}</button>
          </div>
        </form>
      ))}
    </StudioDialog>
  )
}
