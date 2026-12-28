import { useRef, useState } from 'react'
import { addFavorite, removeFavorite } from '../api/explore.js'
import { changeFavoriteCount } from './favoriteCount.js'

// The heart of a published site, on every page that lists some. The page keeps
// showing the confirmed state until the server has answered, and a second press
// on the same heart waits for the first. `toggleFavorite` resolves to the error
// of a change the server refused.
export function useFavoriteToggle({ onStart, onSaved, onFailed }) {
  const pending = useRef(new Set())
  const [favoritingIds, setFavoritingIds] = useState(new Set())

  async function toggleFavorite(site) {
    if (pending.current.has(site.id)) return null
    pending.current.add(site.id)
    setFavoritingIds(new Set(pending.current))
    onStart?.()
    const next = !site.is_favorited
    try {
      if (next) await addFavorite(site.id)
      else await removeFavorite(site.id)
      changeFavoriteCount(next ? 1 : -1)
      onSaved((item) => (item.id === site.id && !!item.is_favorited !== next ? {
        ...item,
        is_favorited: next,
        favorite_count: Math.max(0, (item.favorite_count || 0) + (next ? 1 : -1)),
      } : item), site, next)
      return null
    } catch (requestError) {
      onFailed(requestError)
      return requestError
    } finally {
      pending.current.delete(site.id)
      setFavoritingIds(new Set(pending.current))
    }
  }

  return { favoritingIds, toggleFavorite }
}
