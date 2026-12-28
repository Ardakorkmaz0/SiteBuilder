import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useLanguage } from '../../i18n/useLanguage.js'
import { closeWhenFocusLeaves } from '../../ui/closeWhenFocusLeaves.js'
import { useEscapeToClose } from '../../ui/useEscapeToClose.js'
import { siteAddress } from '../../utils/siteAddress.js'
import { useCompactDashboard } from '../../utils/useCompactDashboard.js'
import StudioDialog from './StudioDialog.jsx'
import { dialogOrigin } from '../../utils/dialogOrigin.js'
import StudioIcon from './StudioIcon.jsx'

const MARGIN = 10
const GAP = 6

function moveInMenu(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]:not(:disabled)')]
  if (!items.length) return
  event.preventDefault()
  const current = items.indexOf(document.activeElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  items[next].focus()
}

// What an owner can do with a site. `actions` is useSiteActions().actions.
function entriesFor({ site, isPinned, busyAction, actions, t }) {
  const address = siteAddress(site)
  const duplicating = busyAction === `duplicate-${site.id}`
  const exporting = busyAction === `export-${site.id}`
  return [
    actions.preview && { icon: 'eye', label: t('Preview'), run: actions.preview },
    { icon: 'arrow', label: t('Continue editing'), run: actions.edit },
    { icon: 'pen', label: t('Rename'), run: actions.rename },
    { icon: isPinned ? 'unpin' : 'pin', label: isPinned ? t('Unpin project') : t('Pin project'), run: actions.togglePin },
    { icon: 'copy', label: duplicating ? t('Duplicating…') : t('Duplicate site'), run: actions.duplicate, busy: duplicating },
    { icon: 'download', label: exporting ? t('Preparing…') : t('Export project'), run: actions.exportProject, busy: exporting },
    site.published && address && { icon: 'open', label: t('Open live site'), href: address.href },
    { icon: 'trash', label: t('Delete site'), run: actions.remove, danger: true },
  ].filter(Boolean)
}

function MenuEntry({ entry, className, iconSize, sheet, onChoose }) {
  const content = (
    <>
      <StudioIcon name={entry.icon} size={iconSize} />
      {entry.label}
      {sheet && <StudioIcon name="right" size={16} />}
    </>
  )
  if (entry.href) {
    return (
      <a role="menuitem" href={entry.href} target="_blank" rel="noreferrer" className={className} onClick={() => onChoose()}>
        {content}
      </a>
    )
  }
  return (
    <button
      type="button"
      role="menuitem"
      className={entry.danger ? `${className} st-danger` : className}
      disabled={entry.busy}
      aria-busy={entry.busy}
      onClick={() => onChoose(entry.run)}
    >
      {content}
    </button>
  )
}

// The ⋯ button of a site: a small menu beside it on a desktop, a sheet from the
// bottom of the screen on a phone. `children` replaces the ⋯ on the button.
export default function SiteActions({
  site, isPinned, busyAction, actions, className = 'st-iconbtn', iconSize = 18, children,
}) {
  const { t } = useLanguage()
  const compact = useCompactDashboard()
  const [origin, setOrigin] = useState(null)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const menuId = useId()
  const open = !!origin
  const popup = open && !compact
  const label = `${t('Project actions')}: ${site.title}`
  const close = () => setOrigin(null)
  const entries = open ? entriesFor({ site, isPinned, busyAction, actions, t }) : []

  useEscapeToClose(popup, close)

  // The keyboard starts at the first entry. The desktop menu goes beside the
  // button, inside the window: measured before it is painted.
  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    menu.querySelector('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true })
    if (!popup) return
    const button = triggerRef.current.getBoundingClientRect()
    const box = menu.getBoundingClientRect()
    const below = button.bottom + GAP
    const top = below + box.height > window.innerHeight - MARGIN ? button.top - box.height - GAP : below
    menu.style.left = `${Math.max(MARGIN, Math.min(window.innerWidth - box.width - MARGIN, button.right - box.width))}px`
    menu.style.top = `${Math.max(MARGIN, top)}px`
  }, [open, popup])

  // It is placed on the window, so it cannot follow its button.
  useEffect(() => {
    if (!popup) return undefined
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOrigin(null)
    }
    const closeOnScroll = (event) => {
      if (!menuRef.current?.contains(event.target)) setOrigin(null)
    }
    const closeOnResize = () => setOrigin(null)
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('resize', closeOnResize)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('resize', closeOnResize)
    }
  }, [popup])

  const choose = (run) => {
    // A dialog the action opens grows out of the ⋯ button and gives focus back
    // to it: the menu entry is gone by then.
    const from = dialogOrigin(triggerRef.current)
    close()
    run?.(site, from)
  }

  return (
    <span ref={rootRef} className="st-menu-root" onBlur={popup ? (event) => closeWhenFocusLeaves(event.currentTarget, close) : undefined}>
      <button
        ref={triggerRef}
        type="button"
        className={className}
        aria-label={label}
        title={t('Actions')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={popup ? menuId : undefined}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' || open) return
          event.preventDefault()
          setOrigin(dialogOrigin(triggerRef.current))
        }}
        onClick={() => setOrigin(open ? null : dialogOrigin(triggerRef.current))}
      >
        {children || <StudioIcon name="dot" size={iconSize} />}
      </button>
      {popup && (
        <div ref={menuRef} id={menuId} role="menu" aria-label={label} className="st-menu" onKeyDown={moveInMenu}>
          {entries.map((entry) => (
            <MenuEntry key={entry.icon} entry={entry} className="st-command" iconSize={15} onChoose={choose} />
          ))}
        </div>
      )}
      {open && compact && (
        <StudioDialog title={site.title} origin={origin} onClose={close}>
          <div ref={menuRef} role="menu" aria-label={label} className="st-actions" onKeyDown={moveInMenu}>
            {entries.map((entry) => (
              <MenuEntry key={entry.icon} entry={entry} className="st-menubtn" iconSize={18} sheet onChoose={choose} />
            ))}
          </div>
        </StudioDialog>
      )}
    </span>
  )
}
