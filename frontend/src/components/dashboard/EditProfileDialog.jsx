import { useRef, useState } from 'react'
import { updateProfile, uploadAvatar } from '../../api/profile.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import { apiError } from '../../utils/errors.js'
import StudioAvatar from './StudioAvatar.jsx'
import StudioDialog from './StudioDialog.jsx'

const FIELDS = ['display_name', 'headline', 'bio', 'location', 'website', 'github', 'twitter', 'instagram']
// The server checks these as addresses or handles and names the one it refused.
const LINK_FIELDS = ['website', 'github', 'twitter', 'instagram']

// `onChange` gets the profile the server returned: after a photo, which is
// stored as soon as it is chosen, and after the form is saved.
export default function EditProfileDialog({ profile, name, namePlaceholder, origin, onChange, onSaved, onClose }) {
  const { t } = useLanguage()
  const [values, setValues] = useState(() => Object.fromEntries(FIELDS.map((key) => [key, profile?.[key] || ''])))
  const [linkError, setLinkError] = useState(null)
  const [error, setError] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const formRef = useRef(null)
  const fileRef = useRef(null)
  const busy = saving || uploading

  async function onSubmit(event) {
    event.preventDefault()
    if (busy) return
    setSaving(true)
    setError('')
    setLinkError(null)
    try {
      const saved = await updateProfile(values)
      onChange(saved)
      onSaved()
    } catch (requestError) {
      setSaving(false)
      const field = LINK_FIELDS.find((key) => requestError?.response?.data?.[key])
      if (field) {
        setLinkError({ field, message: apiError(requestError) })
        formRef.current?.elements.namedItem(field)?.focus()
      } else {
        setError(apiError(requestError))
      }
    }
  }

  async function onPhoto(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploading(true)
    setPhotoError('')
    try {
      onChange(await uploadAvatar(file))
    } catch (requestError) {
      setPhotoError(apiError(requestError))
    } finally {
      setUploading(false)
    }
  }

  const field = (key, label, props = {}) => {
    const refused = linkError?.field === key
    const Control = props.rows ? 'textarea' : 'input'
    return (
      <div className="st-formlabel">
        <label htmlFor={`profile-${key}`}>{label}</label>
        <Control
          id={`profile-${key}`}
          name={key}
          autoComplete="off"
          value={values[key]}
          onChange={(event) => {
            const { value } = event.target
            setValues((previous) => ({ ...previous, [key]: value }))
            if (refused) setLinkError(null)
          }}
          aria-invalid={refused || undefined}
          aria-describedby={refused ? `profile-${key}-error` : undefined}
          {...props}
        />
        {refused && <p id={`profile-${key}-error`} className="st-field-error">{linkError.message}</p>}
      </div>
    )
  }

  return (
    <StudioDialog kind="account-dialog" title={t('Edit profile')} origin={origin} disabled={busy} onClose={onClose}>
      {(requestClose) => (
        <form ref={formRef} onSubmit={onSubmit}>
          <div className="st-picture-row">
            <span className="st-picture-view"><StudioAvatar name={name} url={profile?.avatar_url} /></span>
            <div>
              <button type="button" className="st-btn st-outline" disabled={busy} aria-busy={uploading} onClick={() => fileRef.current?.click()}>
                {uploading ? t('Uploading…') : profile?.avatar_url ? t('Change photo') : t('Upload photo')}
              </button>
              {photoError
                ? <p role="alert" className="st-field-error">{photoError}</p>
                : <small>{t('The photo is saved as soon as you choose it.')}</small>}
            </div>
          </div>
          {field('display_name', t('Display name'), { maxLength: 80, placeholder: namePlaceholder })}
          {field('headline', t('Headline'), { maxLength: 80, placeholder: t('e.g. Product designer') })}
          {field('bio', t('Bio'), { maxLength: 300, rows: 3, placeholder: t('A line or two about you…') })}
          <div className="st-form-pair">
            {field('location', t('Location'), { maxLength: 80, placeholder: t('e.g. Istanbul') })}
            {field('website', t('Website'), { maxLength: 200, placeholder: t('yoursite.com') })}
          </div>
          <p className="st-form-note">{t('Social links')}<small>{t('A handle (@you) or a full link: both work.')}</small></p>
          <div className="st-form-trio">
            {field('github', 'GitHub', { maxLength: 100 })}
            {field('twitter', 'X (Twitter)', { maxLength: 100 })}
            {field('instagram', 'Instagram', { maxLength: 100 })}
          </div>
          {error && <p role="alert" className="st-field-error">{error}</p>}
          <div className="st-formend">
            <button type="button" className="st-btn st-outline st-quiet" disabled={busy} onClick={requestClose}>{t('Cancel')}</button>
            <button type="submit" className="st-btn st-primary" disabled={busy}>{saving ? t('Saving…') : t('Save profile')}</button>
          </div>
          {/* Last, so that the dialog opens on the name and not on this. */}
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml"
            onChange={onPhoto}
          />
        </form>
      )}
    </StudioDialog>
  )
}
