import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { cloneSite } from '../api/sites.js'

// "Use as template": copies a published site into the account and opens it in
// the editor. A guest at the limit is told what an account is for instead.
// `remix` resolves to the error of a copy that failed: it is asked for in a
// dialog, which is where the answer belongs.
export function useRemix({ guestGate }) {
  const navigate = useNavigate()
  const [remixingId, setRemixingId] = useState(null)

  async function remix(site) {
    if (remixingId) return null
    setRemixingId(site.id)
    try {
      const copy = await cloneSite(site.slug)
      navigate(`/editor/${copy.id}`)
      return null
    } catch (requestError) {
      setRemixingId(null)
      if (requestError?.response?.data?.code === 'guest_forbidden' && guestGate('limit')) return null
      return requestError
    }
  }

  return { remixingId, remix }
}
