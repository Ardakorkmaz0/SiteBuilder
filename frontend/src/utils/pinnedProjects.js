// Shared persistence for locally pinned projects and sidebar quick links.
// Storage failures (private mode or blocked storage) degrade silently.

export const PINNED_PROJECTS_KEY = 'pwb_pinned_projects'
const PINNED_SUMMARIES_KEY = 'pwb_pinned_project_summaries'
const EVENT_NAME = 'pwb:pinned-projects-changed'

export function readPinnedProjectIds() {
  try {
    const stored = JSON.parse(localStorage.getItem(PINNED_PROJECTS_KEY) || '[]')
    return new Set(Array.isArray(stored) ? stored : [])
  } catch {
    return new Set()
  }
}

export function writePinnedProjectIds(ids) {
  try {
    localStorage.setItem(PINNED_PROJECTS_KEY, JSON.stringify([...ids]))
  } catch {
    // Storage unavailable; pins remain in memory for the session.
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME))
}

export function syncPinnedSummaries(sites, pinnedIds = readPinnedProjectIds()) {
  if (!Array.isArray(sites)) return
  const pinned = sites
    .filter((site) => pinnedIds.has(site.id))
    .slice(0, 6)
    .map((site) => ({ id: site.id, title: site.title || '', slug: site.slug || '', published: !!site.published }))
  try {
    localStorage.setItem(PINNED_SUMMARIES_KEY, JSON.stringify(pinned))
  } catch {
    // Ignore blocked storage.
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME))
}

export function readPinnedSummaries() {
  try {
    const ids = readPinnedProjectIds()
    if (!ids.size) return []
    const stored = JSON.parse(localStorage.getItem(PINNED_SUMMARIES_KEY) || '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((item) => item && ids.has(item.id) && item.title)
  } catch {
    return []
  }
}

export function subscribePinnedProjects(listener) {
  const onStorage = (event) => {
    if (!event.key || event.key === PINNED_PROJECTS_KEY || event.key === PINNED_SUMMARIES_KEY) listener()
  }
  window.addEventListener(EVENT_NAME, listener)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT_NAME, listener)
    window.removeEventListener('storage', onStorage)
  }
}
