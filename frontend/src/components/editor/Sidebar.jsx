import { Suspense, useState } from 'react'
import { FolderIcon, LayersIcon, SparklesIcon } from '../icons.jsx'
import { useLanguage } from '../../i18n/useLanguage.js'
import { lazyChunk } from '../../utils/lazyChunk.js'

// The component palette pulls in the whole variant library (every snippet,
// its Turkish build, the section kit), and the motion panel its own tools.
// The rail opens on Files in the editor, so neither is wanted at first: both
// load when their tab is pointed at, focused or opened.
const SidebarPalette = lazyChunk(() => import('./SidebarPalette.jsx'))
const AnimationPanel = lazyChunk(() => import('./AnimationPanel.jsx'))

function preloadTab(id) {
  const chunk = id === 'components' ? SidebarPalette : id === 'animation' ? AnimationPanel : null
  // A failed early fetch is retried when the tab is drawn; nothing to report here.
  chunk?.preload().catch(() => {})
}

const TABS = [
  ['files', 'Files', FolderIcon],
  ['components', 'Components', LayersIcon],
  ['animation', 'Animation', SparklesIcon],
]

const RAIL_TAB_KEY = 'pwb_rail_tab'

// Keep all three editor destinations visible. The previous dropdown made every
// switch a two-step action (open menu, then choose); these compact tabs restore
// direct one-click movement without widening the rail.
function RailTabs({ tab, setTab }) {
  const { t } = useLanguage()
  return (
    <div
      role="tablist"
      aria-label={`${t('Files')} / ${t('Components')} / ${t('Animation')}`}
      className="grid min-w-0 flex-1 grid-cols-3 gap-1 p-1.5"
    >
      {TABS.map(([id, label, Icon]) => {
        const active = tab === id
        return (
          <button
            key={id}
            id={`editor-rail-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="editor-rail-panel"
            title={t(label)}
            style={{ fontSize: '0.625rem', letterSpacing: '-0.012em' }}
            onPointerEnter={() => preloadTab(id)}
            onPointerDown={() => preloadTab(id)}
            onFocus={() => preloadTab(id)}
            onClick={() => setTab(id)}
            className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 font-semibold leading-none transition ${
              active
                ? 'bg-[var(--studio-accent-soft)] text-[var(--studio-accent-text)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--studio-accent)_18%,transparent)]'
                : 'text-[var(--studio-text-muted)] hover:bg-[var(--studio-control-hover)] hover:text-[var(--studio-text)]'
            }`}
          >
            <Icon size={14} />
            <span className="w-full truncate text-center">{t(label)}</span>
            {active && <span aria-hidden="true" className="absolute inset-x-2 -bottom-1.5 h-0.5 rounded-full bg-[var(--studio-accent)]" />}
          </button>
        )
      })}
    </div>
  )
}

// The rail remembers which tab you left it on, so reopening the editor lands on
// Files / Components / Animation where you were — but only among the tabs that
// exist in this mode (HTML mode has no file explorer).
function initialTab(hasFiles) {
  const fallback = hasFiles ? 'files' : 'components'
  if (!hasFiles) return 'components'
  try {
    const saved = localStorage.getItem(RAIL_TAB_KEY)
    return TABS.some(([id]) => id === saved) ? saved : fallback
  } catch {
    return fallback
  }
}


// Shared left rail for BOTH editor modes: VS Code-style Files | Components
// tabs. `filesPanel` is the page/file explorer node rendered by the editor;
// `onPickComponent(type)` opts the palette into HTML-placement mode (omitted
// → classic dnd-kit canvas palette, where `onArmPlacement(data)` is the
// click/tap-to-place fallback). `onCollapse` hides the whole rail.
export default function Sidebar({ onPickComponent, onArmPlacement, onCollapse, filesPanel, htmlMotion = null }) {
  const { t } = useLanguage()
  const [tab, setTabState] = useState(() => initialTab(!!filesPanel))
  const setTab = (id) => {
    setTabState(id)
    try {
      localStorage.setItem(RAIL_TAB_KEY, id)
    } catch {
      /* private mode — remembering is a nicety */
    }
  }
  const showFiles = !!filesPanel && tab === 'files'
  const showAnimation = !!filesPanel && tab === 'animation'
  return (
    <aside data-tour="rail-left" className="studio-panel flex w-60 shrink-0 flex-col overflow-hidden border-r">
      <div className="studio-panel flex shrink-0 items-center border-b">
        {filesPanel ? (
          <RailTabs tab={tab} setTab={setTab} />
        ) : (
          <span className="flex-1 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--studio-text-muted)]">
            {t('Components')}
          </span>
        )}
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title={t('Hide panel')}
            aria-label={t('Hide panel')}
            className="px-2 py-2 text-xs text-[var(--studio-text-faint)] hover:text-[var(--studio-text)]"
          >
            «
          </button>
        )}
      </div>

      {showFiles || showAnimation ? (
        <div
          id="editor-rail-panel"
          role="tabpanel"
          aria-labelledby={`editor-rail-tab-${tab}`}
          className="min-h-0 flex-1 overflow-y-auto p-3"
        >
          {showFiles ? filesPanel : (
            <Suspense fallback={null}>
              <AnimationPanel html={htmlMotion} />
            </Suspense>
          )}
        </div>
      ) : (
        <Suspense
          fallback={
            <div
              id={filesPanel ? 'editor-rail-panel' : undefined}
              role={filesPanel ? 'tabpanel' : undefined}
              aria-labelledby={filesPanel ? 'editor-rail-tab-components' : undefined}
              className="min-h-0 flex-1 overflow-y-auto p-3"
            />
          }
        >
          <SidebarPalette
            hasFiles={!!filesPanel}
            onPickComponent={onPickComponent}
            onArmPlacement={onArmPlacement}
          />
        </Suspense>
      )}
    </aside>
  )
}

// Tests and callers that draw the palette straight away can wait for it first.
Sidebar.preload = () => Promise.all([SidebarPalette.preload(), AnimationPanel.preload()])
