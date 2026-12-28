import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { cloneSite, deleteSite, getSite, patchSite } from '../api/sites.js'
import { OwnerPreviewDialog, RenameDialog } from '../components/dashboard/SiteDialogs.jsx'
import { Toast } from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { apiError } from './errors.js'
import {
  readPinnedProjectIds, subscribePinnedProjects, syncPinnedSummaries, writePinnedProjectIds,
} from './pinnedProjects.js'
import { useToast } from './useToast.js'

function downloadProject(site, project) {
  const blob = new Blob([
    JSON.stringify({ format: 'sitebuilder-project', version: 1, site: project }, null, 2),
  ], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${site.slug || 'site'}.sitebuilder.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

// What an owner does with a site from the dashboard, the same on Home, My sites
// and Profile. `sites` is the page's list and `setSites` its setter; `dialogs`
// goes at the end of the page.
export function useSiteActions({ sites, setSites, guestGate, onDuplicated }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { message, toast } = useToast()
  const [pinnedIds, setPinnedIds] = useState(readPinnedProjectIds)
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const [previewing, setPreviewing] = useState(null)
  const [renaming, setRenaming] = useState(null)

  useEffect(() => subscribePinnedProjects(() => setPinnedIds(readPinnedProjectIds())), [])

  function savePins(next, list = sites) {
    writePinnedProjectIds(next)
    syncPinnedSummaries(list, next)
    setPinnedIds(next)
  }

  function togglePin(site) {
    const next = new Set(pinnedIds)
    const pinned = !next.has(site.id)
    if (pinned) next.add(site.id)
    else next.delete(site.id)
    savePins(next)
    toast(pinned ? t('Project pinned') : t('Project unpinned'))
  }

  async function duplicate(site) {
    setBusyAction(`duplicate-${site.id}`)
    setError('')
    try {
      const copy = await cloneSite(site.slug)
      setSites((previous) => [{ ...copy, favorite_count: 0 }, ...(previous || [])])
      onDuplicated?.(copy)
    } catch (requestError) {
      if (requestError?.response?.data?.code === 'guest_forbidden' && guestGate?.('limit')) return
      setError(apiError(requestError))
    } finally {
      setBusyAction('')
    }
  }

  async function exportProject(site) {
    setBusyAction(`export-${site.id}`)
    setError('')
    try {
      downloadProject(site, await getSite(site.id))
    } catch (requestError) {
      setError(apiError(requestError))
    } finally {
      setBusyAction('')
    }
  }

  async function remove(site) {
    if (!window.confirm(t('Delete “{title}”? This cannot be undone.', { title: site.title }))) return
    setError('')
    try {
      await deleteSite(site.id)
    } catch (requestError) {
      setError(apiError(requestError))
      return
    }
    const remaining = sites.filter((item) => item.id !== site.id)
    setSites(remaining)
    if (pinnedIds.has(site.id)) {
      const next = new Set(pinnedIds)
      next.delete(site.id)
      savePins(next, remaining)
    }
    toast(t('Site deleted'))
  }

  // Resolves to the message to show in the dialog, or nothing when it is done.
  async function rename(site, title) {
    try {
      const saved = await patchSite(site.id, { title })
      const next = sites.map((item) => (item.id === site.id
        ? { ...item, title: saved.title, updated_at: saved.updated_at || item.updated_at }
        : item))
      setSites(next)
      syncPinnedSummaries(next, pinnedIds)
      toast(t('Site renamed'))
      return ''
    } catch (requestError) {
      return apiError(requestError)
    }
  }

  const actions = {
    preview: (site, origin, options) => setPreviewing({ id: site.id, origin, ...options }),
    edit: (site) => navigate(`/editor/${site.id}`),
    rename: (site, origin) => setRenaming({ site, origin }),
    togglePin,
    duplicate,
    exportProject,
    remove,
  }

  const previewed = previewing && (sites || []).find((site) => site.id === previewing.id)
  const dialogs = (
    <>
      {previewed && (
        <OwnerPreviewDialog
          site={previewed}
          isPinned={pinnedIds.has(previewed.id)}
          busyAction={busyAction}
          error={error}
          actions={actions}
          startOnPhone={previewing.startOnPhone}
          origin={previewing.origin}
          onClose={() => setPreviewing(null)}
        />
      )}
      {renaming && (
        <RenameDialog site={renaming.site} origin={renaming.origin} onRename={rename} onClose={() => setRenaming(null)} />
      )}
      <Toast message={message} />
    </>
  )

  return { actions, busyAction, pinnedIds, error, toast, dialogs }
}
