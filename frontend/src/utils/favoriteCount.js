import { useEffect, useSyncExternalStore } from 'react'
import { listFavorites } from '../api/explore.js'
import { useAuthStore } from '../store/authStore.js'
import { whenIdle } from './whenIdle.js'

// How many favourites the account has, for the number in the sidebar. Asked
// for once per account when the browser is idle; the pages that add or remove
// a favourite keep it right from then on.
let known = { userId: null, count: null }
let asking = null
const listeners = new Set()

function publish(next) {
  known = next
  for (const listener of listeners) listener()
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const accountId = () => useAuthStore.getState().user?.id ?? null

export function setFavoriteCount(count) {
  publish({ userId: accountId(), count })
}

export function changeFavoriteCount(step) {
  if (known.count === null || known.userId !== accountId()) return
  publish({ ...known, count: Math.max(0, known.count + step) })
}

export function useFavoriteCount() {
  const userId = useAuthStore((state) => state.user?.id ?? null)
  const state = useSyncExternalStore(subscribe, () => known)
  const count = state.userId === userId ? state.count : null

  useEffect(() => {
    if (userId === null || count !== null || asking === userId) return undefined
    return whenIdle(() => {
      if (asking === userId) return
      asking = userId
      listFavorites()
        .then((sites) => {
          if (accountId() === userId && known.userId !== userId) publish({ userId, count: sites.length })
        })
        // A number nobody asked for is not worth an error on the screen.
        .catch(() => {})
        .finally(() => { if (asking === userId) asking = null })
    })
  }, [userId, count])

  return count
}
