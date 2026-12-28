import { useState } from 'react'

// First letter of the first and the last name: "Ada Lovelace" is AL.
function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  const letters = (parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')
  return letters.toLocaleUpperCase()
}

// `small` is the 18-24px picture beside a name on a card.
export default function StudioAvatar({ name, url, small = false }) {
  const [failedUrl, setFailedUrl] = useState('')
  return (
    <span aria-hidden="true" className={small ? 'st-user-avatar st-photo' : 'st-user-avatar'}>
      {url && failedUrl !== url
        ? <img src={url} alt="" onError={() => setFailedUrl(url)} />
        : initials(name)}
    </span>
  )
}
