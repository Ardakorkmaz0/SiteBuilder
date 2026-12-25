import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { importWithRetry, isChunkLoadError, lazyChunk } from '../utils/lazyChunk.js'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { getSite, liveToDraft, sendPageLive, sendVersionLive, setPageHidden, swapLiveChange, updateSite } from '../api/sites.js'
import { getVersionContent, restoreVersion } from '../api/versions.js'
import { useEditorStore, selectCurrentPage, nextHistoryStamp, shownPartOf } from '../store/editorStore.js'
import { inViewSpot } from '../utils/paletteQuick.js'
import { useAuthStore } from '../store/authStore.js'
import { useGuestGate } from '../utils/useGuestGate.jsx'
import { lastPageOutside } from '../utils/lastVisited.js'
import {
  registry,
  CANVAS_WIDTH,
  MOBILE_CANVAS_WIDTH,
  PC_CANVAS_PRESETS,
  MOBILE_CANVAS_PRESETS,
  resolveCanvasPreset,
} from '../components/registry.jsx'
import { componentPresetProps } from '../utils/componentPresets.js'
import AiBar from '../components/editor/AiBar.jsx'
import { loadAiPolicy } from '../utils/aiPolicy.js'
import { aiProviderReady, useAiAvailable } from '../utils/aiProviders.js'
import Sidebar from '../components/editor/Sidebar.jsx'
import {
  ArrowLeftIcon,
  ClockIcon,
  CodeIcon,
  CogIcon,
  EyeIcon,
  KeyboardIcon,
  LightbulbIcon,
  LinkIcon,
  MonitorIcon,
  MoonIcon,
  MoreHorizontalIcon,
  NodeIcon,
  NoteIcon,
  PaletteIcon,
  RedoIcon,
  SaveIcon,
  SparklesIcon,
  SunIcon,
  UndoIcon,
  UploadIcon,
} from '../components/icons.jsx'
import Canvas from '../components/editor/Canvas.jsx'
import { tourWasSeen } from '../utils/editorTour.js'
import { applyHtmlPageSettings, readHtmlPageSettings } from '../utils/htmlPageSettings.js'
import { publishedPagesFor } from '../utils/publishedPages.js'
import { pageLiveStates } from '../utils/pageLiveStates.js'
import { isPreviewMessageSource, previewPageId } from '../utils/previewMessages.js'
import CanvasZoomControl from '../components/editor/CanvasZoomControl.jsx'
import FullscreenStage from '../components/editor/FullscreenStage.jsx'
import useFullscreenEditing from '../components/editor/useFullscreenEditing.js'
import { useEditorAutoSave } from '../components/editor/useEditorAutoSave.js'
import { useLeaveGuard } from '../components/editor/useLeaveGuard.js'
import { isSiteChanged, useSiteConflict } from '../components/editor/useSiteConflict.js'
import { useSessionRecovery } from '../components/editor/useSessionRecovery.js'
import { useEditorSave } from '../components/editor/useEditorSave.js'
import { readZoom, writeZoom } from '../components/editor/canvasZoom.js'
import { dropCoordinates } from '../utils/dropCoordinates.js'
import {
  BRUSH_TARGETS,
  BRUSH_BASIC_COLORS,
  BRUSH_RECENTS_KEY,
  normalizeBrushColor,
  readBrushRecents,
} from '../utils/brush.js'
import PropertiesPanel from '../components/editor/PropertiesPanel.jsx'
import { DEVICE_ICONS, MODE_ICONS } from '../components/editor/stageSwitchIcons.js'
import SwitchLabel from '../components/editor/SwitchLabel.jsx'
import ToolPalette from '../components/editor/ToolPalette.jsx'
import DevicePicker from '../components/editor/DevicePicker.jsx'
import { PALETTE_TOOLS, paletteToolForKey, paletteToolOfType } from '../components/editor/toolPalette.js'
import { toggleSpotlightTarget } from '../components/editor/spotlight.js'
import PageFilesPanel from '../components/editor/PageFilesPanel.jsx'
import { pageFileName } from '../utils/pageFiles.js'
import { DEVICES, isMobileDevice } from '../utils/htmlDevices.js'
import { applyThemeToDocument } from '../utils/htmlTheme.js'
import { replacePageColor } from '../utils/htmlPageColors.js'
import { schemaToResponsiveHtml } from '../utils/responsiveHtml.js'
import { safeFontFaces } from '../utils/fontFaces.js'
import { pageHasShow, pageParts } from '../utils/pageShow.js'
import { withoutBuilderShim } from '../utils/htmlRuntime.js'
import { schemaToSingleHtml } from '../utils/schemaToFiles.js'
import { componentDraftHtml, componentHtmlFiles, pendingComponentSourceDrafts } from '../utils/componentSourceDrafts.js'
import { viewColorMode } from '../utils/colorMode.js'
import { apiError } from '../utils/errors.js'
import { googleFontHrefForTheme } from '../utils/googleFonts.js'
import { canvasFontFamily, hasOwnTheme } from '../utils/theme.js'
import { matchesQuery, MOBILE_EDITOR_QUERY, NARROW_EDITOR_QUERY, useMediaQuery } from '../utils/useMediaQuery.js'
import { fitHtmlEmbedLayout } from '../utils/htmlEmbedMeasure.js'
import { pageHasMotion } from '../utils/motion.js'
import { htmlSnippetSize } from '../utils/htmlSnippetSizing.js'
import { addHtmlStep, takeHtmlStep } from '../utils/htmlHistory.js'
import {
  canvasArrangeKeysLive,
  canvasClipboardOwnsShortcut,
  editorShortcutScope,
  hasDocumentTextSelection,
  hasUnsavedEditorChanges,
  shouldRunEditorAutoSave,
} from '../utils/editorLeave.js'
import { projectSnapshot } from '../utils/projectSnapshot.js'
import { AnimationPanel, HtmlWorkspace, LEFT_RAIL_KEY, readyToDraw, SidebarPalette, takeSite } from '../utils/openEditor.js'
import { whenIdle } from '../utils/whenIdle.js'
import { readEditorRecovery, writeEditorRecovery } from '../utils/editorRecovery.js'
import { aiWizardOffered, markAiWizardOffered } from '../utils/aiWizardOffer.js'
import ScreenWait from '../components/ScreenWait.jsx'
import RecoveryDialog from '../components/editor/RecoveryDialog.jsx'
import SiteConflictDialog from '../components/editor/SiteConflictDialog.jsx'
import UnsavedLeaveDialog from '../components/editor/UnsavedLeaveDialog.jsx'
import {
  clearLocalFileHandle,
  downloadHtmlFile,
  isPickerCancel,
  loadLocalFileHandle,
  openLocalHtmlFile,
  saveAsLocalHtmlFile,
  storeLocalFileHandle,
  supportsLocalFiles,
  writeHtmlToHandle,
} from '../utils/localFile.js'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { accountName } from '../utils/accountName.js'
import { useUiTheme } from '../ui/useUiTheme.js'
import { escapeLayerOpen, useEscapeToClose } from '../ui/useEscapeToClose.js'
import { moveInRadioGroup } from '../ui/radioGroupKeys.js'

import ChunkErrorBoundary from '../components/ChunkErrorBoundary.jsx'
import LiveVersionView from '../components/editor/LiveVersionView.jsx'
import MobileEditorPreview from '../components/editor/MobileEditorPreview.jsx'

// Non-component modules fetched on demand with the same retry-once contract as
// lazyChunk, without reading `.default` (named-export modules have none).
function lazyModule(factory) {
  let pending = null
  return () => {
    pending ||= importWithRetry(factory).catch((error) => {
      pending = null
      throw error
    })
    return pending
  }
}

// The panels and overlays below sit behind a toggle, secondary mode or modal
// and most editor sessions never open them. Lazy-loading them keeps the initial
// editor chunk smaller — code streams in only after the user opens that surface.
const CodePanel = lazyChunk(() => import('../components/editor/CodePanel.jsx'))
const TemplatePicker = lazyChunk(() => import('../components/editor/TemplatePicker.jsx'))
const HistoryPanel = lazyChunk(() => import('../components/editor/HistoryPanel.jsx'))
const NotesPanel = lazyChunk(() => import('../components/editor/NotesPanel.jsx'))
const AiWizard = lazyChunk(() => import('../components/editor/AiWizard.jsx'))
const AiChatPanel = lazyChunk(() => import('../components/editor/AiChatPanel.jsx'))
const SiteControlCenter = lazyChunk(() => import('../components/editor/SiteControlCenter.jsx'))
const ShareComponentDialog = lazyChunk(() => import('../components/editor/ShareComponentDialog.jsx'))
const ElementSpotlight = lazyChunk(() => import('../components/editor/ElementSpotlight.jsx'))
const ComponentSpotlight = lazyChunk(() => import('../components/editor/ComponentSpotlight.jsx'))
const ShortcutsHelp = lazyChunk(() => import('../components/editor/ShortcutsHelp.jsx'))
const EditorTour = lazyChunk(() => import('../components/editor/EditorTour.jsx'))
const CanvasPreview = lazyChunk(() => import('../components/editor/CanvasPreview.jsx'))
const HtmlElementPanel = lazyChunk(() => import('../components/editor/HtmlElementPanel.jsx'))
const CodeActivityOverlay = lazyChunk(() => import('../components/editor/CodeActivityOverlay.jsx'))
const BrushControls = lazyChunk(() => import('../components/editor/BrushControls.jsx'))

// One click away in most sessions: fetched once the editor is open and idle. Fetched
// at the click, a part leaves its place empty for 300 ms at the least (see lazyChunk).
const EARLY_PARTS = [CanvasPreview, SidebarPalette, HtmlElementPanel, AnimationPanel, BrushControls]

// Turning an HTML page into canvas blocks, importing multi-file HTML bundles,
// and creating starter HTML documents are only needed on demand.
const loadHtmlPageMeasure = lazyModule(() => import('../utils/htmlPageMeasure.js'))
const loadHtmlToCanvas = lazyModule(() => import('../utils/htmlToCanvas.js'))
const loadHtmlFiles = lazyModule(() => import('../utils/htmlFiles.js'))
const loadHtmlTemplates = lazyModule(() => import('../utils/htmlTemplates.js'))

// The viewport the editor reopens on: simply the last one the user switched to.
const LAST_VIEWPORT_KEY = 'pwb_default_editor_viewport'
const AI_PANEL_LAYOUT_KEY = 'pwb_ai_panel_layout'
const BROWSER_FRAME_KEY = 'pwb_browser_frame'
const LAPTOP_FRAME_KEY = 'pwb_laptop_frame'
const LIVE_CODE_KEY = 'pwb_live_code'
const LIVE_CODE_HOLD_KEY = 'pwb_live_code_hold'
// How long a written-out card stays before it fades. 0 = until it is dismissed
// or the next edit replaces it.
const LIVE_CODE_HOLDS = [[1500, '1.5s'], [3000, '3s'], [6000, '6s'], [0, 'Until dismissed']]
const CANVAS_ZOOM_KEY = 'pwb_canvas_zoom'
const AUTO_SAVE_KEY = 'pwb_autosave_on_'
const HTML_DEVICE_KEYS = {
  pc: 'pwb_last_html_pc_device',
  mobile: 'pwb_last_html_mobile_device',
}

function readLastViewport() {
  try { return localStorage.getItem(LAST_VIEWPORT_KEY) === 'mobile' ? 'mobile' : 'pc' }
  catch { return 'pc' }
}

function readAiPanelLayout() {
  try { return localStorage.getItem(AI_PANEL_LAYOUT_KEY) === 'compact' ? 'compact' : 'workspace' }
  catch { return 'workspace' }
}

function readBrowserFramePreference() {
  try { return localStorage.getItem(BROWSER_FRAME_KEY) !== '0' }
  catch { return true }
}

function readLiveCodePreference() {
  try { return localStorage.getItem(LIVE_CODE_KEY) !== '0' }
  catch { return true }
}

function readLiveCodeHold() {
  try {
    const saved = Number(localStorage.getItem(LIVE_CODE_HOLD_KEY))
    return LIVE_CODE_HOLDS.some(([ms]) => ms === saved) ? saved : LIVE_CODE_HOLDS[0][0]
  } catch { return LIVE_CODE_HOLDS[0][0] }
}

// Every canvas size in one picker, PC and Mobile together: "std" is on both
// lists, so an item's id names its side ("pc:std", "mobile:std").
const CANVAS_SIZE_ITEMS = [
  ...PC_CANVAS_PRESETS.map((preset) => ({ ...preset, id: `pc:${preset.id}`, w: preset.width, h: preset.fold })),
  ...MOBILE_CANVAS_PRESETS.map((preset) => ({ ...preset, id: `mobile:${preset.id}`, w: preset.width, h: preset.fold })),
]

function readHtmlDevice(viewport) {
  const fallback = viewport === 'mobile' ? 'iphone15pro' : 'fit'
  try {
    const saved = localStorage.getItem(HTML_DEVICE_KEYS[viewport])
    return DEVICES.some((device) => device.id === saved) && isMobileDevice(saved) === (viewport === 'mobile')
      ? saved
      : fallback
  } catch { return fallback }
}

function PanelFallback() {
  const { t } = useLanguage()
  return (
    <div className="flex h-full items-center justify-center text-xs text-gray-400">
      {t('Loading panel…')}
    </div>
  )
}

// Fixed AND sticky both need the export/iframe path in View mode: fixed would
// pin to the editor window otherwise, and sticky on absolute pages needs the
// export runtime's stick handler to sit at its design spot and engage.
function hasFixedComponent(components) {
  for (const component of components || []) {
    if (['fixed', 'sticky'].includes(component?.props?.scrollBehavior)) return true
    if (hasFixedComponent(component?.children)) return true
  }
  return false
}

function nestedFirstCollision(args) {
  const pointerHits = pointerWithin(args)
  const hits = pointerHits.length ? pointerHits : rectIntersection(args)
  const nested = hits.filter((hit) => hit.id !== 'canvas')
  if (!nested.length) return hits
  return nested.slice().sort((a, b) => {
    const ar = args.droppableRects.get(a.id)
    const br = args.droppableRects.get(b.id)
    const areaA = ar ? ar.width * ar.height : Number.MAX_SAFE_INTEGER
    const areaB = br ? br.width * br.height : Number.MAX_SAFE_INTEGER
    return areaA - areaB || (b.data?.value || 0) - (a.data?.value || 0)
  })
}

// The props of a palette snippet dropped on the canvas as an `html` component.
function paletteEmbedProps(item, w, h) {
  return {
    code: item.html,
    _paletteType: item.type || '',
    _siteFont: true,
    _paletteVariant: item.preset || '',
    _baseSize: { w, h },
  }
}

function findDroppableElement(id) {
  const wanted = String(id)
  return [...document.querySelectorAll('[data-builder-droppable-id]')]
    .find((el) => el.getAttribute('data-builder-droppable-id') === wanted)
}

// Explore discovery categories (must match Site.CATEGORY_CHOICES on the server).
const DISCOVERY_CATEGORIES = [
  'portfolio', 'business', 'blog', 'landing', 'shop', 'personal', 'other',
]

function parseDiscoveryTags(value) {
  return String(value || '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 8)
}

// Slim vertical strip shown in place of a collapsed side rail — click to
// reopen. Keeps a visible affordance so the panel never feels "lost".
// z-40 keeps the strips clickable above a narrow-screen drawer backdrop, so
// tapping the opposite strip switches drawers in one tap.
function CollapsedRail({ side, label, onOpen }) {
  const { t } = useLanguage()
  return (
    <button
      type="button"
      onClick={onOpen}
      title={t('Show {label}', { label })}
      className={`studio-panel relative z-40 flex w-7 shrink-0 flex-col items-center gap-2 py-3 text-[var(--studio-text-faint)] transition hover:bg-[var(--studio-control-hover)] hover:text-[var(--studio-text)] ${
        side === 'left' ? 'border-r' : 'border-l'
      }`}
    >
      <span className="text-sm font-bold">{side === 'left' ? '»' : '«'}</span>
      <span
        className="text-[10px] font-semibold uppercase tracking-widest"
        style={{ writingMode: 'vertical-rl' }}
      >
        {label}
      </span>
    </button>
  )
}

// One slot per side rail. Desktop: the open rail sits inline in the flex row.
// Narrow screens (tablet/phone): the rails would crush the canvas (240+288px
// of fixed chrome), so an OPEN rail floats over the canvas as a drawer — the
// collapsed strip stays in the flow behind it and a backdrop click closes it.
function RailSlot({ side, label, open, narrow, onOpen, onClose, children }) {
  if (!open) return <CollapsedRail side={side} label={label} onOpen={onOpen} />
  if (!narrow) return children
  return (
    <>
      <CollapsedRail side={side} label={label} onOpen={onOpen} />
      <div className="absolute inset-0 z-30 bg-black/20" onClick={onClose} />
      <div
        className={`absolute inset-y-0 z-40 flex max-w-[calc(100%-1.75rem)] overflow-hidden shadow-2xl ${
          side === 'left' ? 'left-0' : 'right-0'
        }`}
      >
        {children}
      </div>
    </>
  )
}

// One editor per site. /editor/1 and /editor/2 are the same route, so going
// from one straight to the other (the browser's history menu does it) used to
// keep this component mounted with only the id swapped: the first site's undo
// steps, selection and pending state stayed, and Undo then wrote the first
// site's page over the second's. Keyed by the id, every site starts clean.
// A component anywhere on a page: on it, or inside a section, container or tab.
function findComponentDeep(components, id) {
  if (!id) return null
  for (const component of components || []) {
    if (component.id === id) return component
    const nested = findComponentDeep(component.children, id)
    if (nested) return nested
  }
  return null
}

export default function EditorPage() {
  const { id } = useParams()
  return <SiteEditor key={id} />
}

function SiteEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { language, setLanguage, t } = useLanguage()
  // A guest identity can build here; what it cannot do is put the result in
  // front of other people. The gate answers that once, in one place.
  const { gate: guestGate, dialog: guestDialog } = useGuestGate()
  const { preference: uiThemePreference, setPreference: setUiThemePreference } = useUiTheme()

  const loadSchema = useEditorStore((s) => s.loadSchema)
  const importSchema = useEditorStore((s) => s.importSchema)
  const addComponent = useEditorStore((s) => s.addComponent)
  const addBlock = useEditorStore((s) => s.addBlock)
  const viewport = useEditorStore((s) => s.viewport)
  const setViewport = useEditorStore((s) => s.setViewport)
  const setCanvasPreset = useEditorStore((s) => s.setCanvasPreset)
  const gridStep = useEditorStore((s) => s.gridStep)
  const setGridStep = useEditorStore((s) => s.setGridStep)
  // Exactly-one selection drives the selected HTML embed's content-fit refresh.
  const selectedComponentId = useEditorStore((s) =>
    s.selectedIds.length <= 1 ? s.selectedId : null,
  )
  // Everything about the selected embed that changes how big it renders. Colours
  // and alignment are deliberately absent — they never change the size, and
  // re-measuring on every colour tweak would be wasted work. Drives the re-fit
  // effect below so the box keeps hugging the content after an edit, not just
  // at drop time.
  const selectedEmbedSizeKey = useEditorStore((s) => {
    // Anywhere on the page: a block inside a section is fitted like one on it.
    const c = findComponentDeep(selectCurrentPage(s).components, s.selectedId)
    if (!c || c.type !== 'html' || c.props?._boxManual) return ''
    const p = c.props || {}
    return [p.code, p.tweakFont, p.tweakPadding, p.tweakZoom, p.shape].join('\u0000')
  })
  const pcWidth = useEditorStore((s) => selectCurrentPage(s).canvasWidth || 1000)
  const pcFold = useEditorStore((s) => selectCurrentPage(s).canvasFold || 0)
  const mobileW = useEditorStore((s) => selectCurrentPage(s).mobileWidth || 390)
  const mobileFold = useEditorStore((s) => selectCurrentPage(s).mobileFold || 0)
  const canUndo = useEditorStore((s) => s.past.length > 0)
  const canRedo = useEditorStore((s) => s.future.length > 0)
  const markSaved = useEditorStore((s) => s.markSaved)
  const dirty = useEditorStore((s) => s.dirty)
  // The canvas is showing an AI proposal nobody has accepted yet (see the
  // store's previewBase): nothing of it may be saved.
  const previewing = useEditorStore((s) => !!s.previewBase)
  const authUser = useAuthStore((s) => s.user)
  const editorOwnerId = useRef(authUser?.id).current
  const loadedSiteRef = useRef(false)
  // Back LEAVES the editor. One history step back is usually another editor
  // (open a site, return, open the next), and moving between pages of a design
  // is what the page list is for — this button is the way out.
  const goBack = useCallback(() => navigate(lastPageOutside('/sites')), [navigate])
  const theme = useEditorStore((s) => s.schema.theme)
  // The open page's own theme, when it keeps one ("This page only").
  const openPageTheme = useEditorStore((s) => s.schema.pages.find((p) => p.id === s.currentPageId)?.theme)
  const editorSchema = useEditorStore((s) => s.schema)
  const customCss = useEditorStore((s) => s.schema.customCss)
  const customJs = useEditorStore((s) => s.schema.customJs)
  const colorModeSetting = useEditorStore((s) => s.schema.colorMode)
  const colorModePreview = useEditorStore((s) => s.colorModePreview)
  const setPageMode = useEditorStore((s) => s.setPageMode)
  const setPageSettings = useEditorStore((s) => s.setPageSettings)
  const activePageId = useEditorStore((s) => selectCurrentPage(s).id)
  const showMobileScrollIndicator = useEditorStore(
    (s) => selectCurrentPage(s).showScrollIndicator !== false,
  )
  // Component-canvas link tool (Empty mode mirror of the HTML link tool).
  const linkMode = useEditorStore((s) => s.linkMode)
  const linkSourceId = useEditorStore((s) => s.linkSourceId)
  const setLinkMode = useEditorStore((s) => s.setLinkMode)
  const bindLinkSourceToPage = useEditorStore((s) => s.bindLinkSourceToPage)

  // Captured ONCE at mount, before the page-persist effect can overwrite the
  // stored value with the store's default 'page_home'. Without this the restore
  // always read 'page_home' (the effect fired first), so a refresh only ever
  // returned to the home page — never the page you were actually on.
  const [savedPageOnMount] = useState(() => {
    try { return localStorage.getItem('pwb_page_' + id) || '' } catch { return '' }
  })
  const [title, setTitle] = useState('')
  // The tab says which site is open: two editor tabs used to read the same.
  useDocumentTitle(title.trim() || null)
  const [slug, setSlug] = useState('')
  const [published, setPublished] = useState(false)
  // Whether the site is published as far as the server has told us, readable
  // from a save that is waiting in the queue. `published` above is this
  // render's value, and a waiting save was scheduled in an older render.
  const publishedRef = useRef(false)
  // A moderator took the site down: it stays off the platform whatever the
  // publish switch says (the server enforces it), so say so rather than let
  // Publish look like it worked.
  const [moderationBlocked, setModerationBlocked] = useState(false)
  // Draft and live are apart (the server's live version): when it was last
  // sent live, whether the saved draft differs from it, and whether the editor
  // shows the live pages instead of the draft.
  const [liveAt, setLiveAt] = useState(null)
  const [liveDiffers, setLiveDiffers] = useState(false)
  const [viewLive, setViewLive] = useState(false)
  const [liveBusy, setLiveBusy] = useState(false)
  // Each page on its own: how it compares with what is live, the pages kept off
  // the public site, and the changes to the live site that Ctrl+Z can take
  // back, stamped into the running order of every other undo step.
  const [pageLive, setPageLive] = useState({})
  const [privatePages, setPrivatePages] = useState([])
  const [livePast, setLivePast] = useState([])
  const [liveFuture, setLiveFuture] = useState([])
  const [liveNote, setLiveNote] = useState('')
  // A block the server would drop is refused in the store, out of sight of
  // whichever button or shortcut asked for it: said here, in one place.
  useEffect(() => useEditorStore.subscribe((state, previous) => {
    if (state.insertRefusals !== previous.insertRefusals) {
      setLiveNote(t('This place is full or nested too deeply, so the block was not added.'))
    }
  }), [t])
  const liveStepBusyRef = useRef(false)
  const [siteOptions, setSiteOptions] = useState({})
  const [reviewToken, setReviewToken] = useState('')
  const [customDomain, setCustomDomain] = useState('')
  const [domainStatus, setDomainStatus] = useState('not_connected')
  // Discovery metadata (Explore category chips + free tags).
  const [category, setCategory] = useState('other')
  // Keep the raw text while typing. Rebuilding it from a parsed array on every
  // keypress swallowed commas followed by spaces ("alpha, beta" became
  // "alphabeta"). Parsing happens only when the value is consumed.
  const [tagsText, setTagsText] = useState('')
  const [metaDirty, setMetaDirty] = useState(false)
  const metaRevisionRef = useRef(0)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState('')
  const [activeType, setActiveType] = useState(null)
  // On unless this site was switched off. A new key on purpose: the old one
  // was written as '0' for every site ever opened, so honouring it would keep
  // auto-save off for everyone who never touched the switch.
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(() => {
    try { return localStorage.getItem(AUTO_SAVE_KEY + id) !== '0' }
    catch { return true }
  })
  // Bumped on every switch INTO View, to force a fresh preview document.
  const [viewNonce, setViewNonce] = useState(0)
  const conflict = useSiteConflict()
  const [aiOpen, setAiOpen] = useState(false)
  const [aiPanelLayout, setAiPanelLayout] = useState(readAiPanelLayout)
  const [moreOpen, setMoreOpen] = useState(false)
  useEscapeToClose(moreOpen, () => setMoreOpen(false))
  const [tourOpen, setTourOpen] = useState(false)
  // Text typed into an HTML page that is not an undo step yet (it becomes one
  // at the next action). Undo takes it back, so Undo must not look dead.
  const [htmlTyping, setHtmlTyping] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  useEscapeToClose(accountOpen, () => setAccountOpen(false))
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [wizardOpen, setWizardOpen] = useState(false)
  // What the server lets the assistant offer (Settings → AI assistant). Asked
  // for on open and whenever the tab comes back into focus, so a switch the
  // superadmin flipped reaches an editor that was already open. With the
  // assistant off, its button, panel, wizard and the ✨ edits are not shown.
  const aiOn = useAiAvailable()
  useEffect(() => {
    const refresh = () => { loadAiPolicy({ fresh: true }).catch(() => {}) }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [controlCenterOpen, setControlCenterOpen] = useState(false)
  const [controlCenterFocus, setControlCenterFocus] = useState('')
  // Which tab the control centre opens on — the Share button goes straight to
  // sharing instead of landing on readiness and leaving people hunting.
  const [controlCenterTab, setControlCenterTab] = useState('readiness')

  useEffect(() => {
    try { localStorage.setItem(AI_PANEL_LAYOUT_KEY, aiPanelLayout) } catch { /* ignore */ }
  }, [aiPanelLayout])
  // The header menus are position:fixed, anchored to their trigger
  // button's on-screen rect (computed on open) — robust regardless of header
  // layout (the single-row strip scrolls horizontally; fixed positioning
  // keeps the menus unclipped by that overflow).
  const moreBtnRef = useRef(null)
  const accountBtnRef = useRef(null)
  const resolutionWidthRef = useRef(null)
  const resolutionHeightRef = useRef(null)
  const [menuPos, setMenuPos] = useState({})
  const anchorMenu = (key, ref) => {
    const r = ref.current?.getBoundingClientRect()
    if (r) setMenuPos((m) => ({ ...m, [key]: { top: Math.round(r.bottom + 6), right: Math.round(window.innerWidth - r.right) } }))
  }
  // HTML mode device frame (selector lives in the shared header).
  const [htmlDevice, setHtmlDevice] = useState(() => readHtmlDevice(readLastViewport()))
  const [htmlLandscape, setHtmlLandscape] = useState(false)
  // Component mode View/Edit/Source bar (mirrors the HTML workspace bar).
  // Restored from localStorage so a refresh keeps the surface you were on.
  const [canvasMode, setCanvasMode] = useState(() => {
    try {
      const saved = localStorage.getItem('pwb_canvasmode_' + id)
      return ['view', 'edit', 'source'].includes(saved) ? saved : 'edit'
    } catch { return 'edit' }
  }) // 'view' | 'edit' | 'source'
  const [canvasToolsOpen, setCanvasToolsOpen] = useState(false)
  useEscapeToClose(canvasToolsOpen, () => setCanvasToolsOpen(false))
  const [browserFrameEnabled, setBrowserFrameEnabled] = useState(readBrowserFramePreference)
  const [laptopFrameEnabled, setLaptopFrameEnabled] = useState(() => {
    try { return localStorage.getItem(LAPTOP_FRAME_KEY) === '1' } catch { return false }
  })
  const [liveCodeEnabled, setLiveCodeEnabled] = useState(readLiveCodePreference)
  const [liveCodeHold, setLiveCodeHold] = useState(readLiveCodeHold)
  const [brushMode, setBrushMode] = useState(false)
  const [brushColor, setBrushColor] = useState(() => {
    try { return normalizeBrushColor(localStorage.getItem('pwb_brushcolor_' + id)) || theme?.primaryColor || '#4f46e5' } catch { return '#4f46e5' }
  })
  const [brushTarget, setBrushTarget] = useState(() => {
    try {
      const saved = localStorage.getItem('pwb_brushtarget_' + id)
      return BRUSH_TARGETS.some(([key]) => key === saved) ? saved : 'smart'
    } catch { return 'smart' }
  })
  const [recentBrushColors, setRecentBrushColors] = useState(readBrushRecents)
  const [dragOver, setDragOver] = useState(false)
  // HTML-mode component placement: the palette item the user is about to drop
  // into the HTML document (null when not placing).
  const [pendingType, setPendingType] = useState(null)
  const [pendingHtml, setPendingHtml] = useState(null)
  // Picked with the keyboard: straight to the end of the page, no spot to click.
  const [pendingAtEnd, setPendingAtEnd] = useState(false)
  // Component-canvas tap-to-place: the armed palette item (touch fallback for
  // drag-and-drop) — {type, preset, html, w, h, label} or null. Esc cancels.
  const [pendingPlace, setPendingPlace] = useState(null)
  useEffect(() => {
    if (!pendingPlace) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setPendingPlace(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pendingPlace])
  const jsonInputRef = useRef(null)
  const htmlInputRef = useRef(null)
  const folderInputRef = useRef(null)
  const workspaceRef = useRef(null)
  const codePanelRef = useRef(null)
  // Latest html-mode undo handlers for the global Ctrl+Z listener (which is
  // bound once and must not re-bind on every html change).
  const htmlHistoryRef = useRef({})
  // Multi-page HTML sites: one full document per page, keyed by page id.
  // `siteHtml` is the ACTIVE page's document; the map is what gets saved
  // (schema.pages[i].html) with the home page mirrored to site.html for
  // backward compatibility.
  const currentPageId = useEditorStore((s) => s.currentPageId)
  const storePages = useEditorStore((s) => s.schema.pages)
  const [pageHtmlMap, updatePageHtmlMap] = useState({})
  const latestHtmlMapRef = useRef(pageHtmlMap)
  const htmlForSchemaRef = useRef(new WeakMap())
  const setPageHtmlMap = useCallback((value) => {
    const next = typeof value === 'function' ? value(latestHtmlMapRef.current) : value
    latestHtmlMapRef.current = next
    // A schema bound by import/mode Undo remains the same object while its
    // HTML is edited. Keep that binding current before a later schema action
    // records it, or Undo of a rename would restore an older document.
    const schema = useEditorStore.getState().schema
    if (htmlForSchemaRef.current.has(schema)) htmlForSchemaRef.current.set(schema, next)
    updatePageHtmlMap(next)
  }, [])
  const siteHtml = pageHtmlMap[currentPageId] || ''
  const setSiteHtml = (html) =>
    setPageHtmlMap((m) => ({ ...m, [currentPageId]: html }))
  // Per-page editor mode: the ACTIVE page decides whether the editor shows the
  // HTML workspace ('html') or the component canvas ('empty'). Switching pages
  // reconfigures the whole editor; `pageHtmlMap` still holds the HTML content.
  // A freshly-added HTML page has no document yet — the workspace then shows
  // its starter card in place of the page.
  const currentPageIsHtml =
    (storePages.find((p) => p.id === currentPageId)?.mode || 'empty') === 'html'
  const [htmlDirty, setHtmlDirty] = useState(false)
  const [htmlWorkspaceDirty, setWorkspaceDirty] = useState(false)
  const [componentSourceDrafts, updateComponentSourceDrafts] = useState({})
  const componentSourceDraftsRef = useRef(componentSourceDrafts)
  const setComponentSourceDrafts = useCallback((drafts) => {
    componentSourceDraftsRef.current = drafts
    updateComponentSourceDrafts(drafts)
  }, [])
  const pendingComponentDrafts = useMemo(
    () => pendingComponentSourceDrafts(componentSourceDrafts, editorSchema, pageHtmlMap),
    [componentSourceDrafts, editorSchema, pageHtmlMap],
  )
  const workspaceDirty = htmlWorkspaceDirty || Object.keys(pendingComponentDrafts).length > 0
  // Visitors see something other than the editor: unsaved work, or a saved
  // draft that has not been sent live.
  const draftAhead = liveDiffers || dirty || htmlDirty || metaDirty || workspaceDirty
  // The content last known to match the server: what "edited since saved" is
  // measured against. Set during render so the colours never lag a save by a frame.
  const [savedContent, setSavedContent] = useState(null)
  if (!dirty && !htmlDirty && (savedContent?.pages !== storePages || savedContent?.html !== pageHtmlMap)) {
    setSavedContent({ pages: storePages, html: pageHtmlMap })
  }
  const liveStates = pageLiveStates(storePages, pageLive, savedContent, pageHtmlMap, workspaceDirty || htmlTyping ? currentPageId : null)
  useEffect(() => {
    if (!liveNote) return undefined
    const timer = setTimeout(() => setLiveNote(''), 6000)
    return () => clearTimeout(timer)
  }, [liveNote])
  const [workspaceSession, setWorkspaceSession] = useState(0)
  const htmlRevisionRef = useRef(0)
  // What the last save that went through wrote: see nothingSinceLastSave.
  const lastWrittenRef = useRef(null)

  function markMetaDirty() {
    metaRevisionRef.current += 1
    setMetaDirty(true)
  }

  function changeTitle(value) {
    setTitle(value)
    markMetaDirty()
  }

  function changeCategory(value) {
    setCategory(value)
    markMetaDirty()
  }

  function changeTagsText(value) {
    setTagsText(value)
    markMetaDirty()
  }

  function markHtmlDirty() {
    htmlRevisionRef.current += 1
    setHtmlDirty(true)
  }

  // An import swaps the schema (undoable in the store) AND every page's HTML
  // (held here, outside the store). Undo used to bring the old schema back but
  // leave the imported documents in place. Each import remembers which page
  // HTML belongs to the schema object before and after it; store undo/redo
  // restore those exact objects, so when one of them becomes current again its
  // documents come back with it.
  function rememberHtmlForSchema(schema, htmlMap) {
    if (schema) htmlForSchemaRef.current.set(schema, htmlMap)
  }
  useEffect(() => useEditorStore.subscribe((state, prev) => {
    if (state.schema === prev.schema) return
    const saved = htmlForSchemaRef.current.get(state.schema)
    if (!saved) return
    setPageHtmlMap((current) => (current === saved ? current : saved))
    htmlRevisionRef.current += 1
    setHtmlDirty(true)
    setWorkspaceSession((session) => session + 1)
  }), [setPageHtmlMap])
  // Element selected inside the HTML edit iframe — drives the right-rail
  // element properties panel (null → site settings).
  const [htmlSelection, setHtmlSelection] = useState(null)
  // The element opened in the spotlight overlay (HTML mode), or null.
  const [spotlightElement, setSpotlightElement] = useState(null)
  // The canvas component opened in the spotlight overlay, or null.
  const [spotlightComponentId, setSpotlightComponentId] = useState(null)
  // The element being offered to the community, or null.
  const [shareElement, setShareElement] = useState(null)
  // Link tool has a source picked and is waiting for a target — clicking a
  // page in the Files panel then links the source to that page.
  const [linkArmed, setLinkArmed] = useState(false)
  // Undo/redo for HTML-mode changes. The component editor has the store's
  // history; HTML edits get their own snapshot stacks here. Every HTML
  // mutation funnels through commitHtml so template loads, AI applies,
  // placements, panel edits, and Remove HTML are all undoable.
  const [htmlPast, setHtmlPast] = useState([])
  const [htmlFuture, setHtmlFuture] = useState([])
  // Collapsible side rails. Desktop keeps the user's choice in localStorage;
  // on narrow screens both rails are collapsed and open only as a transient
  // drawer overlay (one side at a time, never persisted), so the desktop
  // preference survives a phone visit. leftOpen/rightOpen are derived, which
  // makes a window resize across the breakpoint reconfigure the rails with no
  // effects involved.
  const preserveHtmlBeforePhone = useCallback(() => {
    if (matchesQuery(MOBILE_EDITOR_QUERY)) saveLifecycleRef.current?.liveHtmlMap({ commit: true })
  }, [])
  const isMobileEditor = useMediaQuery(MOBILE_EDITOR_QUERY, preserveHtmlBeforePhone)
  const isNarrow = useMediaQuery(NARROW_EDITOR_QUERY, preserveHtmlBeforePhone)
  const [deskLeftOpen, setDeskLeftOpen] = useState(() => {
    try { return localStorage.getItem(LEFT_RAIL_KEY) !== '0' } catch { return true }
  })
  const [deskRightOpen, setDeskRightOpen] = useState(() => {
    try { return localStorage.getItem('pwb_right_open') !== '0' } catch { return true }
  })
  const [drawer, setDrawer] = useState(null) // 'left' | 'right' | null — narrow only
  // Full screen takes the page stage alone, so the rails keep their state:
  // they are simply not on the screen while it is on.
  const { fullscreen, toggleFullscreen } = useFullscreenEditing()
  const canvasStageRef = useRef(null)
  const leftOpen = isNarrow ? drawer === 'left' : deskLeftOpen
  const rightOpen = isNarrow ? drawer === 'right' : deskRightOpen
  // How big the component canvas is drawn, and what "fit" currently works out
  // to — the canvas measures it, the toolbar shows it.
  const [canvasZoom, setCanvasZoomState] = useState(() => readZoom(CANVAS_ZOOM_KEY))
  const setCanvasZoom = (next) => { setCanvasZoomState(next); writeZoom(CANVAS_ZOOM_KEY, next) }
  const [canvasFitScale, setCanvasFitScale] = useState(1)
  const setRail = (side, open) => {
    if (isNarrow) {
      setDrawer(open ? side : null)
      return
    }
    if (side === 'left') setDeskLeftOpen(open)
    else setDeskRightOpen(open)
    try {
      localStorage.setItem(side === 'left' ? LEFT_RAIL_KEY : 'pwb_right_open', open ? '1' : '0')
    } catch { /* ignore */ }
  }
  useEffect(() => {
    if (loading || loadFailed || isMobileEditor || !loadedSiteRef.current) return undefined
    // One that cannot be had is asked for again when it is drawn, which says so.
    return whenIdle(() => EARLY_PARTS.forEach((part) => { part.preload().catch(() => {}) }))
  }, [loading, loadFailed, isMobileEditor])
  // Remember the active page + component surface per site, so a browser refresh
  // returns to exactly where the user left off (the HTML workspace's
  // view/edit/source + link sub-tool is persisted inside HtmlWorkspace itself).
  useEffect(() => {
    try { localStorage.setItem('pwb_page_' + id, currentPageId) } catch { /* ignore */ }
  }, [id, currentPageId])
  useEffect(() => {
    try { localStorage.setItem('pwb_canvasmode_' + id, canvasMode) } catch { /* ignore */ }
  }, [id, canvasMode])
  useEffect(() => {
    try { localStorage.setItem(AUTO_SAVE_KEY + id, autoSaveEnabled ? '1' : '0') } catch { /* ignore */ }
  }, [id, autoSaveEnabled])
  useEffect(() => {
    try { localStorage.setItem('pwb_brushcolor_' + id, brushColor) } catch { /* ignore */ }
  }, [id, brushColor])
  useEffect(() => {
    try { localStorage.setItem('pwb_brushtarget_' + id, brushTarget) } catch { /* ignore */ }
  }, [id, brushTarget])
  useEffect(() => {
    try { localStorage.setItem(BRUSH_RECENTS_KEY, JSON.stringify(recentBrushColors)) } catch { /* ignore */ }
  }, [recentBrushColors])
  const rememberBrushColor = useCallback((color) => {
    const next = normalizeBrushColor(color)
    if (!next) return
    if (BRUSH_BASIC_COLORS.includes(next)) return
    setRecentBrushColors((prev) => [next, ...prev.filter((c) => c !== next)].slice(0, 8))
  }, [])
  const chooseBrushColor = (color) => {
    const next = normalizeBrushColor(color)
    if (!next) return
    setBrushColor(next)
    rememberBrushColor(next)
  }
  const switchCanvasMode = (nextMode) => {
    const next = typeof nextMode === 'function' ? nextMode(canvasMode) : nextMode
    // Source drafts behave like the HTML workspace: leaving Source applies the
    // edited document instead of silently throwing it away.
    if (canvasMode === 'source' && next !== 'source') {
      codePanelRef.current?.applyPendingHtml?.(next)
    }
    setCanvasMode(next)
    if (next !== 'edit') setBrushMode(false)
    // Entering View replays the page from the top: bump a nonce that keys the
    // preview iframe, so it always gets a FRESH document. Without it the same
    // srcdoc can be reused and the scroll-reveal animations — which only play
    // once per document — would sit already-revealed on the second visit.
    if (next === 'view') setViewNonce((n) => n + 1)
  }
  const chooseHtmlDevice = (deviceId) => {
    if (deviceId !== htmlDevice) workspaceRef.current?.prepareFrameChange?.()
    setHtmlDevice(deviceId)
    const deviceViewport = isMobileDevice(deviceId) ? 'mobile' : 'pc'
    try {
      localStorage.setItem(HTML_DEVICE_KEYS[deviceViewport], deviceId)
      localStorage.setItem(LAST_VIEWPORT_KEY, deviceViewport)
    } catch { /* ignore */ }
  }
  // Switching PC/Mobile IS the preference: the editor reopens on whichever you
  // used last, so there is no separate "opening screen" picker to keep in sync.
  const chooseViewport = (nextViewport) => {
    const normalized = nextViewport === 'mobile' ? 'mobile' : 'pc'
    setViewport(normalized)
    try { localStorage.setItem(LAST_VIEWPORT_KEY, normalized) } catch { /* ignore */ }
  }
  // The device picker lists PC and Mobile sizes together. A canvas size from
  // the other side switches PC/Mobile first, because setCanvasPreset writes
  // the width of the side the store is on.
  const pickCanvasSize = (itemId) => {
    const at = itemId.indexOf(':')
    const side = itemId.slice(0, at) === 'mobile' ? 'mobile' : 'pc'
    const preset = (side === 'mobile' ? MOBILE_CANVAS_PRESETS : PC_CANVAS_PRESETS)
      .find((candidate) => candidate.id === itemId.slice(at + 1))
    if (!preset) return
    if (side !== useEditorStore.getState().viewport) chooseViewport(side)
    setCanvasPreset(preset)
  }
  // Linked local .html file (File System Access API): every Save also writes
  // the document back to this file. { handle, name } or null. Persisted in
  // IndexedDB per site, so the link survives page reloads; the browser
  // re-prompts for write permission on the first Save of a new session.
  const [localFile, setLocalFile] = useState(null)

  useEffect(() => {
    let active = true
    loadLocalFileHandle(id).then((rec) => {
      // New records are { handle, pageId }; old ones are a bare handle.
      const handle = rec?.handle || rec
      if (active && handle?.name) {
        setLocalFile({ handle, name: handle.name, pageId: rec?.pageId })
      }
    })
    return () => {
      active = false
    }
  }, [id])

  function linkLocalFile(handle, name) {
    setLocalFile({ handle, name, pageId: currentPageId })
    storeLocalFileHandle(id, { handle, pageId: currentPageId })
  }

  function unlinkLocalFile() {
    setLocalFile(null)
    clearLocalFileHandle(id)
  }

  // When the theme picks a Google Font (e.g. "Inter", "Playfair Display"),
  // attach the stylesheet to the editor's <head> so the canvas preview
  // renders the same font the published page will. Keyed by the resolved
  // href, so a colour-only theme tweak doesn't re-request the file.
  const openPageFonts = useEditorStore((s) => s.schema.pages.find((p) => p.id === s.currentPageId)?.fonts)
  // The fonts the site carries inside itself (utils/fontFaces.js), for the
  // canvas to draw its text in, as the published page will.
  const siteFontFaces = useEditorStore((s) => s.schema.fontFaces)
  // Which part of a page shown a part at a time the canvas shows.
  useEditorStore((s) => s.shownPart)
  const showPart = useEditorStore((s) => s.showPart)
  useEffect(() => {
    const css = safeFontFaces(siteFontFaces)
    let tag = document.getElementById('pwb-font-faces')
    if (!css) {
      tag?.remove()
      return undefined
    }
    if (!tag) {
      tag = document.createElement('style')
      tag.id = 'pwb-font-faces'
      document.head.appendChild(tag)
    }
    if (tag.textContent !== css) tag.textContent = css
    return () => { document.getElementById('pwb-font-faces')?.remove() }
  }, [siteFontFaces])
  const themeFontHref = googleFontHrefForTheme(openPageTheme || theme, openPageFonts)
  useEffect(() => {
    let link = document.getElementById('pwb-google-font')
    if (!themeFontHref) {
      if (link) link.remove()
      return
    }
    if (!link) {
      link = document.createElement('link')
      link.id = 'pwb-google-font'
      link.rel = 'stylesheet'
      document.head.appendChild(link)
    }
    if (link.href !== themeFontHref) link.href = themeFontHref
  }, [themeFontHref])

  const leaveGuard = useLeaveGuard({ dirty, htmlDirty, metaDirty, workspaceDirty })

  // Auto-save only at natural BOUNDARIES — not on every edit (that churned the
  // toolbar and saved constantly). We persist in the background when the tab is
  // hidden (switching away, closing, or refreshing) and when you leave the
  // editor (unmount). A ref carries the latest save + dirty flags so the
  // once-bound listeners never fire a stale closure. Undo is unaffected, and the
  // manual Save still owns the linked-file write.
  const sessionRecovery = useSessionRecovery({
    ownerId: editorOwnerId,
    siteId: id,
    isGuest: !!authUser?.is_guest,
    onLost: setError,
    captureProject: () => {
      if (loading || !loadedSiteRef.current) return null
      const store = useEditorStore.getState()
      // The iframe reports dirty state after a debounce. A 401 can arrive while
      // typing is still in that window, so inspect its live document as well.
      const liveMap = liveHtmlMap()
      const liveChanged = Object.keys(liveMap).some((pageId) => liveMap[pageId] !== pageHtmlMap[pageId])
      const codeDrafts = pendingComponentCode()
      if (!(store.dirty || htmlDirty || metaDirty || workspaceDirty || liveChanged || Object.keys(codeDrafts).length)) return null
      const { schema } = projectSnapshot(store.previewBase || store.schema, liveMap)
      return { schema, title, category, tagsText, currentPageId: store.currentPageId, codeDrafts }
    },
  })
  const offerRecovery = sessionRecovery.offer

  // Keep the global Ctrl+Z and canvas shortcut listener pointed at the right
  // history, page mode, and modal state without re-binding it every render.
  // In a layout effect: shortcuts right after a change must reach the handlers
  // of the screen they were pressed on, not the ones from the render before.
  useLayoutEffect(() => {
    htmlHistoryRef.current = {
      undoStep,
      redoStep,
      currentPageIsHtml,
      modalOpen: loading || loadFailed || conflict.open || leaveGuard.promptOpen || !!sessionRecovery.draft || viewLive,
    }
  })

  // The tool palette (ToolPalette): the tool it holds is the placement in
  // progress, when that placement is one of its own. A placement ends with the
  // tool back on Select, so the palette needs no state of its own.
  const activeTool = currentPageIsHtml
    ? (pendingType && !pendingHtml ? paletteToolOfType(pendingType)?.id || 'select' : 'select')
    : (pendingPlace?.tool || 'select')
  function chooseTool(id) {
    const tool = PALETTE_TOOLS.find((one) => one.id === id)
    if (!tool?.type) {
      // Select: stop placing, whatever was being placed.
      setPendingPlace(null)
      setPendingType(null)
      setPendingHtml(null)
      setPendingAtEnd(false)
      return
    }
    if (currentPageIsHtml) {
      setPendingHtml(null)
      setPendingAtEnd(false)
      setPendingType(tool.type)
      return
    }
    switchCanvasMode('edit')
    // With its own default size, so a click centres the block on the point.
    const size = registry[tool.type]?.defaultSize || {}
    setPendingPlace({ type: tool.type, label: registry[tool.type]?.label || tool.label, tool: tool.id, drawable: true, w: size.w, h: size.h })
  }
  const paletteRef = useRef(null)
  useLayoutEffect(() => {
    paletteRef.current = { live: !fullscreen && (currentPageIsHtml || canvasMode === 'edit'), choose: chooseTool }
  })

  const saveLifecycleRef = useRef(null)
  // A save never touches the undo/redo history (markSaved only clears
  // `dirty`), so Undo still works after one, and the server keeps every save
  // as a version the History panel can load.
  const editorSave = useEditorSave({
    lifecycleRef: saveLifecycleRef,
    discardRef: leaveGuard.discardRef,
    conflict,
    sessionMessageRef: sessionRecovery.messageRef,
    onError: setError,
  })
  const { save, saving, autoSaveState, setAutoSaveState } = editorSave
  const { refused: autoSaveRefused, setRefused: setAutoSaveRefused } = editorSave
  // Assign during render rather than in a passive effect. A fast edit followed
  // immediately by Ctrl+S/click Save must observe this render's title, HTML map
  // and dirty flags instead of the previous render's closure.
  saveLifecycleRef.current = {
    save, performSave, liveHtmlMap, dirty, htmlDirty, metaDirty, workspaceDirty, published,
    flushWorkspaceDrafts, historyDraftSnapshot, applyHistoryRestore, captureDetachedDraft,
    shouldSkipQueuedAutoSave: () => !leftEditorRef.current && (!hasUnsavedEditorChanges(saveLifecycleRef.current) || nothingSinceLastSave()),
    loading: loading || loadFailed || !!sessionRecovery.draft || conflict.open, autoSaveEnabled, previewing,
  }
  useEditorAutoSave({
    lifecycleRef: saveLifecycleRef,
    discardRef: leaveGuard.discardRef,
    sessionEndedRef: sessionRecovery.endedRef,
    sessionMessageRef: sessionRecovery.messageRef,
    autoSaveEnabled,
    blocked: loading || loadFailed || !!sessionRecovery.draft || conflict.open,
    previewing,
    dirty,
    htmlDirty,
    metaDirty,
    workspaceDirty,
    content: { schema: editorSchema, htmlMap: pageHtmlMap, title, category, tagsText, published },
    autoSaveState,
    refused: autoSaveRefused,
  })
  // Leaving the editor: its last automatic save goes out from
  // useEditorAutoSave. Capture what it must send while the workspace and code
  // panel are still mounted.
  const leftEditorRef = useRef(false)
  const detachedDraftRef = useRef(null)
  useLayoutEffect(() => {
    leftEditorRef.current = false
    detachedDraftRef.current = null
    return () => {
      leftEditorRef.current = true
      const s = saveLifecycleRef.current
      // Layout cleanup runs before the workspace and code-panel refs vanish,
      // and before the next editor loads its schema into the shared store.
      detachedDraftRef.current = s.captureDetachedDraft()
      const draft = detachedDraftRef.current
      if (!sessionRecovery.endedRef.current && shouldRunEditorAutoSave(s, leaveGuard.discardRef.current) &&
          draft && Object.keys(draft.codeDrafts).length) {
        // Unapplied component source is deliberately separate from its canvas.
        // Keep that source locally rather than converting the page on exit.
        writeEditorRecovery(editorOwnerId, id, {
          schema: projectSnapshot(draft.schema, draft.map).schema,
          title: draft.title, category: draft.category, tagsText: draft.tagsText,
          currentPageId: draft.currentPageId, codeDrafts: draft.codeDrafts,
        })
      }
    }
  }, [editorOwnerId, id, leaveGuard.discardRef, sessionRecovery.endedRef])

  useEffect(() => {
    let active = true
    loadedSiteRef.current = false
    const loadingTimer = setTimeout(() => {
      if (!active) return
      setLoadFailed(false)
      setLoading(true)
    }, 0)
    // StrictMode replays this effect. Only the surviving mount should take
    // the one-shot preload (or start a request when there wasn't one).
    Promise.resolve()
      .then(async () => {
        if (!active) return
        const data = await (takeSite(id) || getSite(id))
        if (active) await readyToDraw(data, savedPageOnMount)
        return data
      })
      .then((data) => {
        if (!active) return
        loadedSiteRef.current = true
        setLoadFailed(false)
        conflict.baseRevisionRef.current = Number.isInteger(data.revision) ? data.revision : null
        setTitle(data.title)
        setSlug(data.slug)
        setPublished(data.published)
        publishedRef.current = !!data.published
        applyLiveState(data)
        setModerationBlocked(!!data.moderation_blocked)
        setSiteOptions(data.site_options || {})
        setReviewToken(data.review_token || '')
        setCustomDomain(data.custom_domain || '')
        setDomainStatus(data.domain_status || 'not_connected')
        setCategory(data.category || 'other')
        setTagsText(Array.isArray(data.tags) ? data.tags.join(', ') : '')
        metaRevisionRef.current = 0
        setMetaDirty(false)
        // Per-page HTML comes out of the schema into the page map (legacy
        // single-document sites carry theirs at the site level — it lands on
        // the first page). See utils/projectSnapshot.js.
        const pages = data.schema?.pages || []
        setPageHtmlMap(loadSchema(data.schema, { legacySiteHtml: data.html }))
        setComponentSourceDrafts({})
        htmlRevisionRef.current = 0
        setHtmlDirty(false)
        // A site's saved schema must not decide which device the editor opens
        // on. Apply the user's global PC/Mobile preference after every load.
        useEditorStore.getState().setViewport(readLastViewport())
        // Restore the page the user was last editing (per-site) so a refresh
        // stays put instead of bouncing back to the home page. Uses the value
        // captured at mount (savedPageOnMount), not a fresh read — the persist
        // effect has already rewritten localStorage to the default by now.
        if (savedPageOnMount && pages.some((p) => p.id === savedPageOnMount)) {
          useEditorStore.getState().selectPage(savedPageOnMount)
        }
        // Read only after the API has verified this account can access the site.
        const recovery = readEditorRecovery(editorOwnerId, id)
        offerRecovery(recovery)
        // First-visit onboarding: a completely EMPTY site auto-opens the AI
        // wizard once — "describe it → get a full site" converts far better
        // than a blank canvas. The flag is set the moment it opens, so
        // closing it never nags again. Only when the AI can actually answer:
        // without a key, the questions led to a "no provider" error at the end.
        // What it may answer with is the server's to say, and the site is often
        // here before that: asked too early, the wizard stayed away on the first
        // visit and came up over the editor on a later one.
        const empty =
          !pages.some((p) => (p.components || []).length > 0) &&
          !pages.some((p) => (p.html || '').trim()) &&
          !(data.html || '').trim()
        if (!recovery && empty && !aiWizardOffered(id)) {
          // Saving clears dirty even when the canvas is no longer empty.
          const emptySchema = useEditorStore.getState().schema
          loadAiPolicy().catch(() => {}).then(() => {
            const { dirty, schema } = useEditorStore.getState()
            const begun = dirty || schema !== emptySchema || htmlRevisionRef.current > 0 || metaRevisionRef.current > 0
            if (!active || begun || !aiProviderReady() || aiWizardOffered(id)) return
            markAiWizardOffered(id)
            setWizardOpen(true)
          })
        }
      })
      .catch((e) => {
        if (!active) return
        setLoadFailed(true)
        setError(apiError(e))
      })
      .finally(() => {
        clearTimeout(loadingTimer)
        if (active) setLoading(false)
      })
    return () => {
      active = false
      clearTimeout(loadingTimer)
    }
  }, [id, loadSchema, savedPageOnMount, editorOwnerId, setPageHtmlMap, setComponentSourceDrafts, conflict.baseRevisionRef, offerRecovery])

  // Mouse drags start after 5px of travel (so plain clicks stay clicks).
  // Touch drags start after a 250ms hold — the standard long-press pattern
  // that leaves quick swipes free to scroll the palette/canvas on phones.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )
  // What a screen reader is told about dragging. The library's own English
  // told people to press the space bar, which no sensor here answers to, and
  // read out internal ids ("comp_8f2k was moved over droppable area …").
  const dragAccessibility = useMemo(() => ({
    screenReaderInstructions: { draggable: t('Drag with the mouse or a finger.') },
    announcements: {
      onDragStart: () => t('Picked up.'),
      onDragOver: ({ over }) => (over ? t('Over a place it can go.') : t('Not over a place it can go.')),
      onDragEnd: () => t('Dropped.'),
      onDragCancel: () => t('Dragging cancelled.'),
    },
  }), [t])

  // Keyboard shortcuts: undo/redo, duplicate, delete, arrow-nudge.
  useEffect(() => {
    function onKey(e) {
      const mod = e.ctrlKey || e.metaKey
      // editorShortcutScope owns the ordering: Save stays live while typing,
      // everything else yields to the focused field. See its comment for what
      // went wrong when undo was checked first.
      const scope = editorShortcutScope(e)
      if (scope === 'save') {
        e.preventDefault()
        const lifecycle = saveLifecycleRef.current
        if (!lifecycle?.loading) lifecycle?.save()
        return
      }
      if (scope === 'field' || e.defaultPrevented) return

      const key = e.key.toLowerCase()
      if (mod && (key === 'z' || key === 'y')) {
        if (htmlHistoryRef.current.modalOpen || escapeLayerOpen()) return
        e.preventDefault()
        const h = htmlHistoryRef.current
        if (key === 'y' || e.shiftKey) h.redoStep?.()
        else h.undoStep?.()
        return
      }

      // Cheat-sheet: Ctrl+/ or ? toggles it (any mode).
      if ((mod && e.key === '/') || e.key === '?') {
        e.preventDefault()
        setShortcutsOpen((o) => !o)
        return
      }

      // The tool palette's letters, on both kinds of page (toolPalette.js),
      // while the palette is on screen: an HTML page shows it in Edit only,
      // and a letter pressed in Source armed a tool behind the source.
      const paletteOnScreen = paletteRef.current?.live && !!document.querySelector('[data-tool-palette]')
      if (!mod && !e.altKey && !htmlHistoryRef.current.modalOpen && !escapeLayerOpen() && paletteOnScreen) {
        const tool = paletteToolForKey(e.key)
        if (tool) {
          e.preventDefault()
          paletteRef.current.choose(tool.id)
          return
        }
      }

      // Everything below is the component-canvas arrange layer — not HTML pages.
      if (htmlHistoryRef.current.currentPageIsHtml || htmlHistoryRef.current.modalOpen) return
      if (!canvasArrangeKeysLive(e, { canvasMode, fullscreen, layerOpen: escapeLayerOpen() })) return
      const state = useEditorStore.getState()

      if (mod && key === 'a') { e.preventDefault(); state.selectAll(); return }
      if (mod && ['c', 'x', 'v'].includes(key)) {
        // Only take the key when the component clipboard has work to do;
        // otherwise leave the browser's own copy/cut/paste alone.
        // Only page-level blocks can be copied; a block inside a container
        // would otherwise take the key and copy nothing.
        const topLevel = new Set((selectCurrentPage(state).components || []).map((c) => c.id))
        if (!canvasClipboardOwnsShortcut(key, {
          hasSelection: state.selectedIds.some((id) => topLevel.has(id)),
          hasClipboard: state.clipboard.length > 0,
          textSelected: hasDocumentTextSelection(),
        })) return
        e.preventDefault()
        if (key === 'c') state.copySelection()
        else if (key === 'x') state.cutSelection()
        else state.pasteClipboard()
        return
      }
      if (mod && key === 'd') { e.preventDefault(); state.duplicateSelection(); return }

      if (!state.selectedIds.length) return

      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); state.removeSelection(); return }
      if (e.key === 'Escape') { e.preventDefault(); state.selectComponent(null); return }
      if (selectCurrentPage(state).flowMode) return
      const step = e.shiftKey ? 10 : 1
      if (e.key === 'ArrowLeft') { e.preventDefault(); state.nudgeSelection(-step, 0) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); state.nudgeSelection(step, 0) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); state.nudgeSelection(0, -step) }
      else if (e.key === 'ArrowDown') { e.preventDefault(); state.nudgeSelection(0, step) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canvasMode, fullscreen])

  // The component link tool only applies to the Empty-mode Edit canvas. Drop it
  // whenever we leave that surface (View/Source, or an HTML page) so it can't
  // linger and hijack clicks somewhere it doesn't belong.
  useEffect(() => {
    if (linkMode && (currentPageIsHtml || canvasMode !== 'edit')) setLinkMode(false)
  }, [linkMode, currentPageIsHtml, canvasMode, setLinkMode])

  // Clicking a cross-page link (#pageId) inside the HTML View iframe posts a
  // 'pwb-navigate' message (the iframe is sandboxed and can't switch pages
  // itself). Honour it so links can be tested right in the editor, the same
  // way the published page does. Bound once; the latest pages and page switch
  // are read through a ref (it used to have no dependency list at all, so the
  // listener was torn down and re-added on every render of the editor).
  const navigateTargetRef = useRef(null)
  navigateTargetRef.current = { storePages, switchToPage }
  useEffect(() => {
    const onMsg = (e) => {
      if (e.data?.type !== 'pwb-navigate') return
      // Only a page preview of this editor may ask, told by which window it is
      // (a sandboxed frame has no origin to check): the request used to be
      // taken from any window, so a frame a third party put in the page, or a
      // window that opened the editor, could switch the page being edited.
      if (!isPreviewMessageSource(e, null, document)) return
      const pid = previewPageId(e.data.hash)
      const { storePages: pages, switchToPage: go } = navigateTargetRef.current || {}
      if (pid && pages?.some((p) => p.id === pid)) go(pid)
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])

  function onDragStart(event) {
    const data = event.active.data.current
    setActiveType(data?.from === 'palette' ? data.type : null)
  }

  // Auto-scroll the canvas while dragging near its top/bottom edge, so long
  // pages can receive drops below the fold. (dnd-kit's built-in autoscroll
  // doesn't reach our nested scroll container reliably.)
  function onDragMove(event) {
    const startY = event.activatorEvent?.clientY
    if (startY == null) return
    const y = startY + (event.delta?.y ?? 0)
    const scroller = document.getElementById('canvas-scroll')
    if (!scroller) return
    const rect = scroller.getBoundingClientRect()
    const EDGE = 70
    if (y > rect.bottom - EDGE) scroller.scrollTop += 16
    else if (y < rect.top + EDGE) scroller.scrollTop -= 16
  }

  function canNestPaletteDrop(d) {
    if (!d?.type || d.type === 'region') return false
    if (d.type === 'navbar') {
      return componentPresetProps('navbar', d.preset)?.navLayout === 'vertical'
    }
    return true
  }

  function onDragEnd(event) {
    setActiveType(null)
    const { active, over } = event
    const data = active.data.current
    // Only palette drops add components; existing items move via FreeCanvasItem.
    if (!over || data?.from !== 'palette') return
    const translated = active.rect.current.translated

    // Dropped onto a native container/tab panel: keep it as a child of that
    // structure. For tabs, the store tags it with the currently active tab.
    if (over.id && over.id !== 'canvas' && canNestPaletteDrop(data)) {
      let x = 12
      let y = 12
      const targetEl = findDroppableElement(over.id)
      if (targetEl && translated) {
        const point = dropCoordinates(targetEl, translated.left, translated.top, document.getElementById('free-canvas'))
        x = point.x
        y = point.y
      }
      // A palette snippet stays the snippet that was dragged: an `html`
      // component inside the container, like one dropped on the page.
      if (data.html) {
        const w = data.w || 360
        const h = data.h || 120
        addComponent('html', Math.max(0, x), Math.max(0, y), over.id, null, { w, h }, paletteEmbedProps(data, w, h))
        autoFitDroppedEmbed()
        return
      }
      addComponent(data.type, Math.max(0, x), Math.max(0, y), over.id, data.preset, { w: data.w, h: data.h })
      return
    }

    // Drop position relative to the canvas, from the dragged preview's rect.
    let x = 24
    let y = 24
    const canvasEl = document.getElementById('free-canvas')
    if (canvasEl && translated) {
      const rect = canvasEl.getBoundingClientRect()
      const canvasScale = Number(canvasEl.dataset?.builderCanvasScale) || 1
      x = (translated.left - rect.left) / canvasScale
      y = (translated.top - rect.top) / canvasScale
    }

    // Most visual palette variants carry an HTML snippet. On the free canvas it
    // drops as ONE editable `html` component sized to fit the snippet.
    if (data.html) {
      addBlock([{
        type: 'html',
        x: Math.max(0, x),
        y: 0,
        w: data.w || 360,
        h: data.h || 120,
        props: {
          code: data.html,
          _paletteType: data.type || '',
          _siteFont: true,
          _paletteVariant: data.preset || '',
          _baseSize: { w: data.w || 360, h: data.h || 120 },
        },
      }], y)
      autoFitDroppedEmbed()
      return
    }

    // Legacy schema-component drop (kept for safety; the unified palette uses html).
    if (data.type) addComponent(data.type, x, y, null, data.preset, { w: data.w, h: data.h })
  }

  // Tap-to-place drop: same insert logic as a palette drag, but the position
  // comes from a click/tap on the free canvas (touch devices can't reliably
  // start a drag). The component lands centred on the tapped point — inside
  // the section, container or tab panel that was tapped, if any (`inside`:
  // its id and the point in its own coordinates). A section never goes inside
  // another one: it is a band of the page.
  function placePendingAt(x, y, inside = null, size = null) {
    const d = pendingPlace
    if (!d) return
    setPendingPlace(null)
    // A palette tool dragged across the canvas: the block takes the box drawn.
    const drawn = size ? { ...d, w: Math.max(20, Math.round(size.w)), h: Math.max(20, Math.round(size.h)) } : d
    placeData(drawn, x, y, inside)
  }

  // A palette item picked with the keyboard has no spot to land on: it goes
  // centred below everything on the page (in the canvas being edited), and is
  // selected, so the arrow keys move it on from there.
  function placeAtEnd(d) {
    const state = useEditorStore.getState()
    const page = selectCurrentPage(state)
    const mobile = state.viewport === 'mobile'
    const width = mobile ? (page.mobileWidth || MOBILE_CANVAS_WIDTH) : (page.canvasWidth || CANVAS_WIDTH)
    const bottom = (page.components || []).reduce((lowest, c) => {
      const box = (mobile ? c.mobileLayout || c.layout : c.layout) || {}
      return Math.max(lowest, (box.y || 0) + (box.h || 0))
    }, 0)
    placeData(d, width / 2, bottom + 24 + (d.h || 120) / 2)
  }

  // A palette variant added by its number key: below the selected block, or
  // in the middle of the part of the canvas on screen, selected.
  function placeInView(d) {
    const state = useEditorStore.getState()
    const page = selectCurrentPage(state)
    const mobile = state.viewport === 'mobile'
    const width = mobile ? (page.mobileWidth || MOBILE_CANVAS_WIDTH) : (page.canvasWidth || CANVAS_WIDTH)
    const top = (page.components || []).find((c) => c.id === state.selectedId && state.selectedIds.length <= 1)
    const selected = top ? (mobile ? top.mobileLayout || top.layout : top.layout) : null
    let view = { top: 0, height: 600 }
    const canvasEl = document.getElementById('free-canvas')
    const scroller = document.getElementById('canvas-scroll')
    if (canvasEl && scroller) {
      // The part of the canvas the scroller shows, in canvas coordinates: a
      // zoomed canvas can be scrolled sideways as well as down.
      const scale = Number(canvasEl.dataset?.builderCanvasScale) || 1
      const canvasRect = canvasEl.getBoundingClientRect()
      const scrollRect = scroller.getBoundingClientRect()
      const top = Math.max(0, (scrollRect.top - canvasRect.top) / scale)
      const bottom = Math.max(top, (Math.min(scrollRect.bottom, canvasRect.bottom) - canvasRect.top) / scale)
      const left = Math.max(0, (scrollRect.left - canvasRect.left) / scale)
      const right = Math.max(left, (Math.min(scrollRect.right, canvasRect.right) - canvasRect.left) / scale)
      view = { top, height: bottom - top, left, width: right - left }
    }
    const spot = inViewSpot({ selected, view, canvasWidth: width, width: d.w || 360, height: d.h || 120 })
    placeData(d, spot.x, spot.y)
  }

  function placeData(d, x, y, inside = null) {
    const w = d.w || 360
    const h = d.h || 120
    if (inside?.parentId && canNestPaletteDrop(d)) {
      const ix = Math.max(0, Math.round(inside.x - w / 2))
      const iy = Math.max(0, Math.round(inside.y - h / 2))
      if (d.html) {
        addComponent('html', ix, iy, inside.parentId, null, { w, h }, paletteEmbedProps(d, w, h))
        autoFitDroppedEmbed()
        return
      }
      addComponent(d.type, ix, iy, inside.parentId, d.preset, { w: d.w, h: d.h })
      return
    }
    const px = Math.max(0, Math.round(x - w / 2))
    const py = Math.max(0, Math.round(y - h / 2))
    if (d.html) {
      addBlock([{
        type: 'html',
        x: px,
        y: 0,
        w,
        h,
        props: {
          code: d.html,
          _paletteType: d.type || '',
          _siteFont: true,
          _paletteVariant: d.preset || '',
          _baseSize: { w, h },
        },
      }], py)
      autoFitDroppedEmbed()
      return
    }
    if (d.type) addComponent(d.type, px, py, null, d.preset, { w: d.w, h: d.h })
  }

  // Palette embeds land with the palette's GUESSED size, so the selection
  // frame overshoots the real block to the right/bottom. Right after the drop,
  // measure the snippet's true rendered size and snap the box onto it —
  // addBlock selects the new component, so selectedId is the fresh embed.
  // Always measured/applied at the PC design width: fitEmbedBox re-bases the
  // box + _baseSize there and auto-mode mobile re-derives from it, so a drop
  // made in the Mobile viewport never flips the page into manual-mobile mode.
  // Measure one embed and snap its box onto the content. `record` false makes
  // the fit share the caller's undo step (the drop, or the edit that triggered
  // the re-fit) so one Undo doesn't first restore an intermediate size.
  async function fitEmbedNow(componentId) {
    const page = selectCurrentPage(useEditorStore.getState())
    const comp = findComponentDeep(page.components, componentId)
    if (!comp || comp.type !== 'html') return
    // The user hand-sized this one — their size wins until they press Fit.
    if (comp.props?._boxManual) return
    // Measure with at least as much room as the block was DESIGNED for, not
    // just its current box. A button whose label grew would otherwise be
    // measured inside its own narrow box: the label wraps, the content now
    // "fills" the box, and the fit makes it taller and taller instead of wider.
    // The palette's designed width is the natural ceiling — the box can grow
    // back up to it, never past it, so a text block never balloons.
    const designed = comp.props?._paletteType
      ? htmlSnippetSize(comp.props._paletteType, comp.props._paletteVariant, null)
      : null
    const room = Math.max(Math.round(comp.layout?.w || 360), Math.round(designed?.w || 0))
    await fitHtmlEmbedLayout(comp, room, (patch) => {
      // Re-check the component still exists (fast undo / delete during measure).
      const fresh = selectCurrentPage(useEditorStore.getState()).components
      if (findComponentDeep(fresh, componentId)) {
        useEditorStore.getState().fitEmbedBox(componentId, patch, { record: false })
      }
    }, { font: canvasFontFamily(useEditorStore.getState().schema, selectCurrentPage(useEditorStore.getState())) })
  }

  // The block just dropped is the one selected now; it is read here, not when
  // the timer fires, so two quick adds each get their own fit.
  function autoFitDroppedEmbed() {
    const dropped = useEditorStore.getState().selectedId
    window.setTimeout(() => fitEmbedNow(dropped), 30)
  }

  // Keep the box hugging the content AFTER the drop too: edit a block's text or
  // padding and its size key changes, so re-measure and re-snap. Without this
  // the selection frame is only honest at drop time and drifts from the block
  // with every edit. Only fires when the key changes while the SAME block stays
  // selected — merely clicking a block never resizes it behind the user's back.
  const embedFitRef = useRef({ id: null, key: '' })
  useEffect(() => {
    const seen = embedFitRef.current
    const changed = seen.id === selectedComponentId && seen.key !== selectedEmbedSizeKey
    embedFitRef.current = { id: selectedComponentId, key: selectedEmbedSizeKey }
    if (!changed || !selectedComponentId || !selectedEmbedSizeKey) return undefined
    const timer = window.setTimeout(() => fitEmbedNow(selectedComponentId), 250)
    return () => window.clearTimeout(timer)
  }, [selectedComponentId, selectedEmbedSizeKey])

  // Single entry point for changing siteHtml: snapshots the previous value
  // for Undo and clears the Redo stack. `reseedWorkspace` forces an open
  // edit/source surface to reload the new document — required when the
  // change did NOT originate from the workspace itself (templates, imports,
  // undo/redo), or its stale copy would clobber the change on the next
  // mode switch.
  function commitHtml(next, { reseedWorkspace = false } = {}) {
    const previous = latestHtmlMapRef.current[currentPageId] || ''
    if (next === previous) return
    const at = nextHistoryStamp()
    setHtmlPast((past) => addHtmlStep(past, { pageId: currentPageId, html: previous, at }))
    setHtmlFuture([])
    // A new edit ends what could be redone in the OTHER undo list too: after
    // undoing a page delete, a change to the document left Redo lit, and it
    // deleted the page again on top of the newer work.
    if (useEditorStore.getState().future.length) useEditorStore.setState({ future: [], futureAt: [] })
    setSiteHtml(next)
    markHtmlDirty()
    if (reseedWorkspace) workspaceRef.current?.setDocument?.(next)
  }

  // Switching a canvas page to HTML updates both page.mode and pageHtmlMap;
  // keeping both snapshots bound to the single store history entry means one
  // Undo cleanly restores the canvas page (and clears pageHtmlMap for it).
  function clearComponentDraftForPage(pageId, pages) {
    const drafts = componentSourceDraftsRef.current
    if (!Object.keys(drafts).length) return
    const idx = pages.findIndex((p) => p.id === pageId)
    if (idx < 0) return
    const name = pageFileName(pages[idx], idx === 0, pages)
    if (!Object.prototype.hasOwnProperty.call(drafts, name)) return
    const next = { ...drafts }
    delete next[name]
    setComponentSourceDrafts(next)
  }

  function applyHtmlPage(pageId, htmlText, { reseedWorkspace = false } = {}) {
    const state = useEditorStore.getState()
    const targetPage = state.schema.pages.find((p) => p.id === pageId)
    clearComponentDraftForPage(pageId, state.schema.pages)
    if (targetPage && targetPage.mode !== 'html') {
      const mapBefore = pageId === currentPageId ? liveHtmlMap() : liveHtmlMap({ commit: true })
      const nextMap = { ...mapBefore, [pageId]: htmlText }
      rememberHtmlForSchema(state.schema, mapBefore)
      setPageMode(pageId, 'html')
      rememberHtmlForSchema(useEditorStore.getState().schema, nextMap)
      setHtmlFuture([])
      setPageHtmlMap(nextMap)
      markHtmlDirty()
      if (reseedWorkspace && pageId === currentPageId) workspaceRef.current?.setDocument?.(htmlText)
      return
    }
    if (pageId === currentPageId) {
      commitHtml(htmlText, { reseedWorkspace })
      return
    }
    const at = nextHistoryStamp()
    const previous = latestHtmlMapRef.current[pageId] || ''
    setHtmlPast((past) => addHtmlStep(past, { pageId, html: previous, at }))
    setHtmlFuture([])
    if (useEditorStore.getState().future.length) useEditorStore.setState({ future: [], futureAt: [] })
    setPageHtmlMap((m) => ({ ...m, [pageId]: htmlText }))
    markHtmlDirty()
  }

  // …and the other way round: a new step recorded in the store (a page
  // renamed, a theme edit) ends what could be redone in the documents' list.
  // Recording updates history before changing the design. A coalesced edit
  // only replaces its stamp, but still ends the document redo branch.
  useEffect(() => useEditorStore.subscribe((state, before) => {
    if ((state.past !== before.past || state.pastAt !== before.pastAt) && state.schema === before.schema && !state.future.length) {
      setHtmlFuture((list) => (list.length ? [] : list))
    }
  }), [])

  // A single-page edit keeps its legacy entry; an operation spanning several
  // HTML pages carries their documents together, so one Undo is one action.
  function htmlEntryDocuments(entry) {
    return entry.documents || { [entry.pageId]: entry.html }
  }

  function reverseHtmlEntry(entry) {
    const current = latestHtmlMapRef.current
    if (!entry.documents) return { pageId: entry.pageId, html: current[entry.pageId] || '', at: entry.at }
    return {
      documents: Object.fromEntries(Object.keys(entry.documents).map((pageId) => [pageId, current[pageId] || ''])),
      at: entry.at,
    }
  }

  function restoreHtmlEntry(entry) {
    const documents = htmlEntryDocuments(entry)
    setPageHtmlMap((current) => ({ ...current, ...documents }))
    markHtmlDirty()
    if (Object.prototype.hasOwnProperty.call(documents, currentPageId)) {
      workspaceRef.current?.setDocument?.(documents[currentPageId])
    }
  }

  function undoHtml() {
    if (!htmlPast.length) return
    const { step, rest } = takeHtmlStep(htmlPast)
    const reverse = reverseHtmlEntry(step)
    setHtmlPast(rest)
    setHtmlFuture((future) => addHtmlStep(future, reverse))
    restoreHtmlEntry(step)
  }

  // Undo takes the newest step of either stack: page documents, or the site
  // itself. A document can be edited from a different page's source panel,
  // so both stacks remain available on canvas pages too. Redo brings back the
  // step undone last, which is the one with the lowest stamp.
  const stampOf = (entry) => (entry && Number.isFinite(entry.at) ? entry.at : 0)
  function undoDraftStep() {
    const live = workspaceRef.current?.getHtml?.()
    if (currentPageIsHtml && (workspaceDirty || htmlTyping) && live != null && live !== siteHtml) {
      // Source can run ahead of the committed map. Undo that edit first and
      // keep its exact text for Redo instead of skipping it (and losing it).
      setHtmlFuture(addHtmlStep([], { pageId: currentPageId, html: live, at: nextHistoryStamp() }))
      if (useEditorStore.getState().future.length) useEditorStore.setState({ future: [], futureAt: [] })
      workspaceRef.current?.setDocument?.(siteHtml)
      markHtmlDirty()
      return
    }
    const store = useEditorStore.getState()
    const htmlAt = htmlPast.length ? stampOf(htmlPast[htmlPast.length - 1]) : -1
    const siteAt = store.past.length ? (store.pastAt[store.pastAt.length - 1] ?? 0) : -1
    if (htmlAt < 0 && siteAt < 0) return
    if (siteAt > htmlAt) store.undo()
    else undoHtml()
  }
  function redoDraftStep() {
    const live = workspaceRef.current?.getHtml?.()
    if (currentPageIsHtml && (workspaceDirty || htmlTyping) && live != null && live !== siteHtml) {
      commitHtml(live)
      return
    }
    const store = useEditorStore.getState()
    const htmlAt = htmlFuture.length ? stampOf(htmlFuture[htmlFuture.length - 1]) : Infinity
    const siteAt = store.future.length ? (store.futureAt[0] ?? 0) : Infinity
    if (htmlAt === Infinity && siteAt === Infinity) return
    if (siteAt < htmlAt) store.redo()
    else redoHtml()
  }

  function redoHtml() {
    if (!htmlFuture.length) return
    const { step, rest } = takeHtmlStep(htmlFuture)
    const reverse = reverseHtmlEntry(step)
    setHtmlFuture(rest)
    setHtmlPast((past) => addHtmlStep(past, reverse))
    restoreHtmlEntry(step)
  }

  // Switch the active page: commit whatever the open workspace surface holds
  // into the page we are LEAVING first, so edits can't be lost or leak into
  // the next page. The workspace remounts per page (key={currentPageId}).
  function flushWorkspaceDrafts() {
    if (codePanelRef.current) codePanelRef.current.applyPendingHtml?.('source')
    else {
      const drafts = pendingComponentCode()
      if (Object.keys(drafts).length) {
        const schema = useEditorStore.getState().schema
        for (const file of componentHtmlFiles(schema, latestHtmlMapRef.current)) {
          if (!Object.prototype.hasOwnProperty.call(drafts, file.name)) continue
          applyComponentSourceHtml({
            pageId: file.pageId,
            html: componentDraftHtml(schema, file, drafts[file.name]),
          })
        }
        setComponentSourceDrafts({})
      }
    }
    liveHtmlMap({ commit: true })
  }

  function switchToPage(pageId) {
    if (pageId === currentPageId) return
    flushWorkspaceDrafts()
    setHtmlSelection(null)
    useEditorStore.getState().selectPage(pageId)
  }

  function editBrowserPage(pageId) {
    const targetIsHtml = (storePages.find((p) => p.id === pageId)?.mode || 'empty') === 'html'
    if (targetIsHtml) {
      try { localStorage.setItem(`pwb_htmlmode_${id}`, 'edit') } catch { /* ignore */ }
      if (pageId === currentPageId) workspaceRef.current?.showEdit?.()
      else switchToPage(pageId)
      return
    }
    switchToPage(pageId)
    switchCanvasMode('edit')
  }

  function editBrowserFavicon() {
    openSiteControlCenter('readiness', 'favicon')
  }

  function openSiteControlCenter(nextTab = 'readiness', focusField = '') {
    // Source edits live in the workspace until Apply/Save. Content tools
    // must start from that document or their first edit replaces the draft
    // with the last saved HTML. Record the handoff separately for Undo.
    flushWorkspaceDrafts()
    setControlCenterFocus(focusField)
    setControlCenterTab(nextTab)
    setControlCenterOpen(true)
  }

  function changeBrowserAddress(value) {
    const raw = String(value || '').trim()
    const canonicalUrl = !raw || /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    setPageSettings(currentPageId, { canonicalUrl })
  }

  // Load an HTML document into a specific page (Files panel ⬆ / empty-page
  // import). Undoable like every other HTML change.
  function importHtmlIntoPage(pageId, htmlText) {
    applyHtmlPage(pageId, htmlText, { reseedWorkspace: true })
  }

  function applyComponentSourceHtml({ pageId, html, nextMode = 'source' }) {
    if (!pageId || typeof html !== 'string') return
    // Applying raw HTML moves that page to the dedicated HTML editor. Its
    // component design remains in the schema and "Remove HTML" can restore it.
    try { localStorage.setItem(`pwb_htmlmode_${id}`, nextMode) } catch { /* ignore */ }
    importHtmlIntoPage(pageId, html)
  }

  // The walkthrough runs itself once, on a first visit to the editor, and
  // only after the site is on screen — a tour pointing at a spinner teaches
  // nothing. Afterwards it lives in the ⋯ menu.
  // Not over the AI wizard, which a new empty site opens by itself: the first
  // tour bubble landed on top of it. The tour starts once the wizard is closed.
  useEffect(() => {
    if (loading || wizardOpen || tourWasSeen()) return undefined
    const timer = window.setTimeout(() => setTourOpen(true), 700)
    return () => window.clearTimeout(timer)
  }, [loading, wizardOpen])

  // An uploaded page's settings ARE its document: the panel reads the head and
  // writes back into it, so a hand edit in Source shows up in the controls and
  // a control actually changes the published page.
  const htmlPageSettings = useMemo(
    () => (currentPageIsHtml ? readHtmlPageSettings(siteHtml) : null),
    [currentPageIsHtml, siteHtml],
  )

  function changeHtmlPageSettings(patch) {
    const live = workspaceRef.current?.getHtml?.() ?? siteHtml
    const next = applyHtmlPageSettings(live, patch)
    if (next !== live) commitHtml(next, { reseedWorkspace: true })
  }

  function applyManagedSchema(nextSchema) {
    if (!nextSchema || nextSchema === useEditorStore.getState().schema) return
    const store = useEditorStore.getState()
    store.record('content-manager')
    useEditorStore.setState({ schema: nextSchema, dirty: true })
  }

  function applySitePatch(data) {
    // Options can report a newer server revision without loading its content.
    // Keep the revision belonging to this editor's document for its next save.
    if (data?.site_options !== undefined) setSiteOptions(data.site_options || {})
    if (data?.review_token !== undefined) setReviewToken(data.review_token || '')
    if (data?.custom_domain !== undefined) setCustomDomain(data.custom_domain || '')
    if (data?.domain_status !== undefined) setDomainStatus(data.domain_status || 'not_connected')
  }

  // A theme, or one colour swapped, is one document operation across the pages
  // that follow the site theme (or the open page alone when it keeps its own).
  // Take pending typing as its own step first, then snapshot every changed page.
  function applyThemeToAllHtmlPages(theme, options) {
    transformHtmlPages((html) => applyThemeToDocument(html, theme), options)
  }

  function replaceHtmlColor(from, to, options) {
    transformHtmlPages((html) => replacePageColor(html, from, to), options)
  }

  function transformHtmlPages(transform, { pageOnly = false } = {}) {
    const before = liveHtmlMap({ commit: true })
    const pages = useEditorStore.getState().schema.pages
    const next = { ...before }
    const documents = {}
    for (const page of pages) {
      if (pageOnly ? page.id !== currentPageId : hasOwnTheme(page)) continue
      const previous = before[page.id] || ''
      if (!previous.trim()) continue
      const applied = transform(previous)
      if (applied == null || applied === previous) continue
      documents[page.id] = previous
      next[page.id] = applied
    }
    if (!Object.keys(documents).length) return
    const at = nextHistoryStamp()
    setHtmlPast((past) => addHtmlStep(past, { documents, at }))
    setHtmlFuture([])
    if (useEditorStore.getState().future.length) useEditorStore.setState({ future: [], futureAt: [] })
    setPageHtmlMap(next)
    markHtmlDirty()
    if (Object.prototype.hasOwnProperty.call(documents, currentPageId)) {
      workspaceRef.current?.setDocument?.(next[currentPageId])
    }
  }

  // The page documents as they are right now: the map, with the open HTML
  // workspace's document folded in — it runs ahead of the map while the user
  // types. Save and export both write this, through projectSnapshot, so a
  // backup can never hold an older page than the server does. `commit` also
  // brings the map up to date (save does; an export only reads).
  function liveHtmlMap({ commit = false } = {}) {
    const live = workspaceRef.current?.getHtml?.()
    const map = { ...latestHtmlMapRef.current }
    if (live != null && live !== (map[currentPageId] || '')) {
      map[currentPageId] = live
      // As an undo step: the typing becomes one only when the pointer next
      // goes down, and once the save has taken it as the page's own document
      // there is nothing left to record then, so Undo could not reach it.
      if (commit) commitHtml(live)
    }
    return map
  }

  // Whether the last save wrote everything there is. Asked when an automatic save
  // that waited behind it gets its turn: what that save changed is not drawn yet
  // then, and the flags of the last drawing still say there is something to save.
  function nothingSinceLastSave() {
    const written = lastWrittenRef.current
    if (!written) return false
    const live = workspaceRef.current?.getHtml?.()
    return useEditorStore.getState().schema === written.schema &&
      htmlRevisionRef.current === written.htmlRevision && metaRevisionRef.current === written.metaRevision &&
      (live == null || live === (latestHtmlMapRef.current[currentPageId] || '')) &&
      !Object.keys(pendingComponentCode()).length
  }

  function pendingComponentCode() {
    return pendingComponentSourceDrafts(
      componentSourceDraftsRef.current, useEditorStore.getState().schema, latestHtmlMapRef.current,
    )
  }

  function captureDetachedDraft() {
    if (!loadedSiteRef.current) return null
    const store = useEditorStore.getState()
    return {
      schema: store.previewBase || store.schema,
      currentPageId: store.currentPageId,
      map: liveHtmlMap(),
      codeDrafts: pendingComponentCode(),
      title, category, tagsText,
    }
  }

  // `wantPublished` is a boolean only when the save IS the publish switch.
  // Every other save keeps the site as it is, and reads that when it runs, not
  // when it was scheduled: an automatic save fires 2.5s after an edit, and one
  // that queued behind a publish request still held "not published" and took
  // the site down again the moment the publish finished (and put a site that
  // was just unpublished back up).
  async function performSave(wantPublished, { auto = false, versionSource, force = false, goLive = false } = {}) {
      if (!loadedSiteRef.current) return null
      const nextPublished = typeof wantPublished === 'boolean' ? wantPublished : publishedRef.current
      setAutoSaveState('saving')
      // While an AI proposal is drawn on the canvas, the design is the one it
      // was drawn over: a save pressed (or already queued) at that moment
      // writes that, never the proposal.
      const detached = detachedDraftRef.current
      const storeNow = detached || useEditorStore.getState()
      const schemaBase = storeNow.previewBase || storeNow.schema
      const map = detached ? detached.map : liveHtmlMap({ commit: true })
      // A save may finish after the user has already made another edit. These
      // snapshots ensure we acknowledge only the exact revision sent below.
      const htmlRevisionAtSave = htmlRevisionRef.current
      const metaRevisionAtSave = metaRevisionRef.current
      const baseRevisionAtSave = conflict.baseRevisionRef.current
      // Per-page html rides inside the schema; the home page's document is
      // mirrored to site.html so single-page flows (and old data) keep working.
      const { schema, homeHtml: html } = projectSnapshot(schemaBase, map)
      // A blank title 400s on the server (required field) and so does one
      // over 100 chars (model max_length) — save with a safe value instead
      // of failing the whole request over the title input.
      const safeTitle = (title.trim() || 'Untitled site').slice(0, 100)
      const tags = parseDiscoveryTags(tagsText)
      // Write the linked local file BEFORE the network round-trip: the Save
      // click is a fresh user gesture, so Chrome still allows the readwrite
      // permission re-prompt. After a slow server request the activation can
      // expire and the prompt gets auto-denied — the write would fail
      // silently every time. The link belongs to the page it was created on.
      let fileError = ''
      // Old saved links have no page id and belong to Home. An explicit id
      // must still name an HTML page: replacing a project can remove that
      // page, and must never write the new Home over the unrelated old file.
      const linkedPageId = localFile?.pageId ?? schema.pages[0]?.id
      const linkedPage = schema.pages.find((page) => page.id === linkedPageId)
      const fileHtml = linkedPage?.mode === 'html' ? map[linkedPageId] ?? '' : undefined
      // Writing the linked local file needs a fresh user gesture (Chrome
      // permission), which an automatic save doesn't have — so auto-save skips
      // the disk write and only persists to the server. The manual Save still
      // updates the file.
      if (!auto && localFile?.handle && fileHtml !== undefined) {
        try {
          await writeHtmlToHandle(localFile.handle, fileHtml)
        } catch (e) {
          fileError = e?.message || String(e)
        }
      }
      // A published site ships its pages as documents: what a visitor, a
      // crawler and a link-preview scraper receive is the page itself, not the
      // app shell with the title written in afterwards. Sent only when the
      // draft goes live (`goLive`): any other save, automatic ones included,
      // changes the draft and leaves visitors on the live version.
      const publishedPages = nextPublished && goLive
        ? publishedPagesFor(schema, map, safeTitle, slug)
        : undefined
      let data
      try {
        data = await updateSite(
          id,
          {
            title: safeTitle, schema, html, category, tags,
            // "Save mine anyway" overrides the draft, not what another tab did
            // to the site: what this tab knows of `published` is out of date by
            // definition, so only an explicit choice is sent.
            ...(force && typeof wantPublished !== 'boolean' ? {} : { published: nextPublished }),
            ...(publishedPages ? { published_pages: publishedPages } : {}),
            // "Save mine anyway" leaves it out, and the server takes the save.
            ...(!force && baseRevisionAtSave != null ? { base_revision: baseRevisionAtSave } : {}),
          },
          { saveSource: versionSource || (auto ? 'auto' : 'manual') },
        )
      } catch (e) {
        // The save sent on the way out of the editor, from a tab that another
        // one has saved over since. There is no dialog left to ask in, so the
        // changes are kept as a local draft that this site offers to restore
        // when it is opened again — before, they were gone without a word.
        if (leftEditorRef.current && !leaveGuard.discardRef.current && isSiteChanged(e)) {
          const latest = detachedDraftRef.current
          writeEditorRecovery(editorOwnerId, id, {
            schema: latest ? projectSnapshot(latest.schema, latest.map).schema : schema,
            title: latest?.title ?? safeTitle,
            category: latest?.category ?? category,
            tagsText: latest?.tagsText ?? tagsText,
            currentPageId: latest?.currentPageId ?? storeNow.currentPageId,
            codeDrafts: latest?.codeDrafts || {}, reason: 'site_changed',
          })
        }
        throw e
      }
      if (Number.isInteger(data.revision)) conflict.baseRevisionRef.current = data.revision
      lastWrittenRef.current = { schema: schemaBase, htmlRevision: htmlRevisionAtSave, metaRevision: metaRevisionAtSave }
      conflict.resolve()
      setAutoSaveRefused(false)
      // Taken offline: the server dropped every step that could be taken back.
      if (publishedRef.current && !data.published) {
        setLivePast([])
        setLiveFuture([])
        setViewLive(false)
      }
      publishedRef.current = !!data.published
      setPublished(data.published)
      applyLiveState(data)
      setModerationBlocked(!!data.moderation_blocked)
      setSlug(data.slug)
      if (htmlRevisionRef.current === htmlRevisionAtSave) setHtmlDirty(false)
      if (metaRevisionRef.current === metaRevisionAtSave) {
        setTitle(data.title || safeTitle)
        setCategory(data.category || category)
        setTagsText(Array.isArray(data.tags) ? data.tags.join(', ') : tags.join(', '))
        setMetaDirty(false)
      }
      // Every canvas mutation replaces the Zustand schema object. If it has
      // changed during this request, its newer revision must remain dirty.
      const leaving = detachedDraftRef.current
      const sameSchema = leaving ? leaving.schema === schemaBase : useEditorStore.getState().schema === schemaBase
      if (!leftEditorRef.current && sameSchema) markSaved()
      const sameDetachedHtml = !leaving || JSON.stringify(leaving.map) === JSON.stringify(map)
      const pendingCode = Object.keys(leaving ? leaving.codeDrafts : pendingComponentCode()).length > 0
      if (sameSchema && sameDetachedHtml &&
          htmlRevisionRef.current === htmlRevisionAtSave && metaRevisionRef.current === metaRevisionAtSave &&
          !pendingCode) {
        sessionRecovery.clearRestored()
      }
      setAutoSaveState('saved')
      if (!auto && fileError) {
        setError(t('Saved to the server, but writing {name} failed: {error}', { name: localFile.name, error: fileError }))
      }
      return data
  }


  // These values describe content, rather than acknowledgement flags: a save
  // may clear dirty state while an edit made during its request still differs.
  function historyDraftSnapshot() {
    const store = useEditorStore.getState()
    const map = liveHtmlMap()
    const pending = pendingComponentCode()
    return {
      schema: store.previewBase || store.schema,
      html: JSON.stringify(map),
      metadata: JSON.stringify([title, category, tagsText, publishedRef.current]),
      codeDrafts: JSON.stringify(pending),
      unsaved: store.dirty || htmlDirty || metaDirty || workspaceDirty ||
        Object.keys(pending).length > 0 ||
        Object.keys(map).some((pageId) => map[pageId] !== latestHtmlMapRef.current[pageId]),
    }
  }

  function applyHistoryRestore(fresh) {
    // The restore endpoint returns the full site after the
    // rollback — push the schema + html back into the editor
    // store + local state so the canvas reflects it immediately
    // (no manual reload needed).
    const beforeStore = useEditorStore.getState()
    const prevPageId = beforeStore.currentPageId
    const prevViewport = beforeStore.viewport
    {
      // The per-page html map comes back exactly like the initial load.
      setPageHtmlMap(fresh?.schema ? loadSchema(fresh.schema, { legacySiteHtml: fresh.html }) : {})
      const afterStore = useEditorStore.getState()
      afterStore.setViewport(prevViewport)
      if (prevPageId && afterStore.schema.pages.some((p) => p.id === prevPageId)) {
        afterStore.selectPage(prevPageId)
      }
      setHtmlPast([])
      setHtmlFuture([])
      // The draft's own steps end here, and so do the live site's: with nothing
      // newer on the list, Ctrl+Z after a load would change what visitors see.
      setLivePast([])
      setLiveFuture([])
      htmlRevisionRef.current = 0
      setHtmlDirty(false)
      setWorkspaceDirty(false)
      setComponentSourceDrafts({})
      setHtmlSelection(null)
      setSpotlightElement(null)
      sessionRecovery.clearRestored()
      setAutoSaveState('idle')
      setAutoSaveRefused(false)
      // Remount the HTML workspace so a source textarea or editable
      // iframe cannot retain the pre-restore document and auto-save it
      // back over the version the user just loaded.
      setWorkspaceSession((session) => session + 1)
    }
    if (Number.isInteger(fresh?.revision)) conflict.baseRevisionRef.current = fresh.revision
    if (fresh?.title !== undefined) setTitle(fresh.title)
    if (fresh?.slug !== undefined) setSlug(fresh.slug)
    if (fresh?.category !== undefined) setCategory(fresh.category || 'other')
    if (fresh?.tags !== undefined) {
      setTagsText(Array.isArray(fresh.tags) ? fresh.tags.join(', ') : '')
    }
    metaRevisionRef.current = 0
    setMetaDirty(false)
    if (fresh?.published !== undefined) {
      publishedRef.current = !!fresh.published
      setPublished(fresh.published)
    }
    applyLiveState(fresh)
    markSaved()
  }

  function restoreHistoryVersion(versionId, pageId) {
    return loadIntoDraft(() => restoreVersion(id, versionId, pageId))
  }

  // "Copy live to draft": the live version back in the draft, through the
  // same path as loading a saved version (unsaved work is saved first).
  async function copyLiveToDraft() {
    setLiveBusy(true)
    try {
      const fresh = await loadIntoDraft(() => liveToDraft(id))
      if (fresh) setViewLive(false)
    } catch (e) {
      setError(apiError(e))
    } finally {
      setLiveBusy(false)
    }
  }

  // An older version sent live, rendered here as the draft is on a publish.
  // The draft is left as it is; only visitors see the change.
  async function sendHistoryVersionLive(versionId) {
    if (!window.confirm(t('Send this version live? Visitors will see it. Your draft stays as it is.'))) return null
    try {
      return await editorSave.run(async () => {
        const content = await getVersionContent(id, versionId)
        const map = {}
        const versionPages = (content?.schema?.pages || []).map((page, index) => {
          const own = typeof page.html === 'string' ? page.html : ''
          const legacyHome = !page?.mode && index === 0 && !own.trim() && String(content?.html || '').trim()
            ? content.html
            : ''
          const isHtml = page?.mode === 'html' || (!page?.mode && (!!own.trim() || !!legacyHome))
          if (!isHtml) return page
          map[page.id] = own.trim() ? own : index === 0 ? content.html || '' : ''
          return page.mode === 'html' ? page : { ...page, mode: 'html' }
        })
        const versionSchema = { ...(content?.schema || {}), pages: versionPages }
        const pages = publishedPagesFor(versionSchema, map, title, slug)
        const data = await sendVersionLive(id, versionId, pages, conflict.baseRevisionRef.current)
        if (Number.isInteger(data.revision)) conflict.baseRevisionRef.current = data.revision
        publishedRef.current = !!data.published
        setPublished(data.published)
        applyLiveState(data)
        return data
      })
    } catch (e) {
      if (isSiteChanged(e)) conflict.refuse()
      else setError(apiError(e))
      return null
    }
  }

  // What a response says about the live site. A `live_undo` means this response
  // changed it, which makes one undo step.
  function applyLiveState(data) {
    if (!data) return
    if (data.live_at !== undefined) setLiveAt(data.live_at || null)
    if (data.live_differs !== undefined) setLiveDiffers(!!data.live_differs)
    if (data.page_live !== undefined) setPageLive(data.page_live || {})
    if (data.private_pages !== undefined) setPrivatePages(data.private_pages || [])
    if (data.live_undo) {
      setLivePast((past) => [...past.slice(-9), { snapshot: data.live_undo, at: nextHistoryStamp() }])
      setLiveFuture([])
    }
  }

  // A change to the live site moves the revision by one and leaves the draft
  // alone. Any other number means someone else saved: the next save has to be
  // told so, not be handed the new revision.
  function followLiveRevision(data) {
    if (data?.revision === conflict.baseRevisionRef.current + 1) conflict.baseRevisionRef.current = data.revision
    publishedRef.current = !!data.published
    setPublished(data.published)
  }

  // A file's menu acts on the saved page: work on screen is saved first, in the
  // one queue every write goes through.
  async function withSavedDraft(change) {
    try {
      return await editorSave.run(async () => {
        if (leftEditorRef.current) return null
        flushSync(() => saveLifecycleRef.current.flushWorkspaceDrafts())
        const lifecycle = saveLifecycleRef.current
        if (lifecycle.historyDraftSnapshot().unsaved) await lifecycle.performSave()
        if (leftEditorRef.current) return null
        const data = await change()
        followLiveRevision(data)
        applyLiveState(data)
        return data
      })
    } catch (e) {
      if (isSiteChanged(e)) conflict.refuse()
      else setError(apiError(e))
      return null
    }
  }

  async function sendFileLive(pageId) {
    if (guestGate('publish')) return
    const page = storePages.find((item) => item.id === pageId)
    if (!page) return
    // Allowed, since each file goes live on its own, but /s/<slug>/ answers with
    // the home page: without it the site's own address does not open.
    if (page.id !== storePages[0]?.id && liveStates[storePages[0]?.id] === 'none'
      && !window.confirm(t('The home page is not live yet, so the site address will not open until it is. Send {name} live anyway?', { name: page.name }))) return
    const data = await withSavedDraft(() => {
      const store = useEditorStore.getState()
      const map = liveHtmlMap({ commit: true })
      const { schema } = projectSnapshot(store.previewBase || store.schema, map)
      const rendered = publishedPagesFor(schema, map, title, slug).find((item) => item.pageId === pageId)
      if (!rendered) throw new Error(t('This page is empty, so there is nothing to send live.'))
      return sendPageLive(id, rendered, conflict.baseRevisionRef.current)
    })
    if (data) setLiveNote(t('{name} is live. Ctrl+Z takes it back.', { name: page.name }))
  }

  async function setFileHidden(pageId, hidden) {
    const page = storePages.find((item) => item.id === pageId)
    if (!page) return
    const data = await withSavedDraft(() => setPageHidden(id, pageId, hidden, conflict.baseRevisionRef.current))
    if (data) setLiveNote(hidden ? t('{name} is hidden from the public. Ctrl+Z takes it back.', { name: page.name }) : t('{name} can go live again.', { name: page.name }))
  }

  async function swapLiveStep(entry, { undoing }) {
    if (liveStepBusyRef.current) return
    liveStepBusyRef.current = true
    try {
      // Sends the revision: a step from before another tab's change could undo
      // the wrong thing, so that tab's change has to be seen first.
      const data = await editorSave.run(() => swapLiveChange(id, entry.snapshot, conflict.baseRevisionRef.current))
      followLiveRevision(data)
      // The response carries the snapshot for the opposite direction.
      applyLiveState({ ...data, live_undo: null })
      const opposite = { snapshot: data.live_undo, at: entry.at }
      if (undoing) {
        setLivePast((past) => past.filter((item) => item !== entry))
        setLiveFuture((future) => [...future, { ...opposite, undoneAt: nextHistoryStamp() }])
      } else {
        setLiveFuture((future) => future.filter((item) => item !== entry))
        setLivePast((past) => [...past, opposite])
      }
      setLiveNote(undoing ? t('The change to the live site was taken back.') : t('The change to the live site is back.'))
    } catch (e) {
      if (isSiteChanged(e)) {
        conflict.refuse()
        return
      }
      // Gone for good (a newer change pushed it out): it stops being offered.
      if (e?.response?.data?.code === 'live_undo_gone') {
        setLivePast((past) => past.filter((item) => item !== entry))
        setLiveFuture((future) => future.filter((item) => item !== entry))
      }
      setError(apiError(e))
    } finally {
      liveStepBusyRef.current = false
    }
  }

  // Undo takes the newest step of any kind. Text typed into a page and not
  // committed yet is newer than anything with a stamp.
  function undoStep() {
    const store = useEditorStore.getState()
    const entry = livePast[livePast.length - 1]
    const typed = workspaceRef.current?.getHtml?.()
    const typing = currentPageIsHtml && (workspaceDirty || htmlTyping) && typed != null && typed !== siteHtml
    const siteAt = store.past.length ? (store.pastAt[store.pastAt.length - 1] ?? 0) : -1
    const htmlAt = htmlPast.length ? stampOf(htmlPast[htmlPast.length - 1]) : -1
    if (entry && !typing && entry.at > Math.max(siteAt, htmlAt)) {
      swapLiveStep(entry, { undoing: true })
      return
    }
    undoDraftStep()
  }
  function redoStep() {
    const store = useEditorStore.getState()
    const entry = liveFuture[liveFuture.length - 1]
    const siteAt = store.past.length ? (store.pastAt[store.pastAt.length - 1] ?? 0) : -1
    const htmlAt = htmlPast.length ? stampOf(htmlPast[htmlPast.length - 1]) : -1
    // A new edit ends what could be redone, here as in the other lists.
    if (entry && Math.max(siteAt, htmlAt) > entry.undoneAt) {
      setLiveFuture([])
    } else if (entry) {
      const siteNext = store.future.length ? (store.futureAt[0] ?? 0) : Infinity
      const htmlNext = htmlFuture.length ? stampOf(htmlFuture[htmlFuture.length - 1]) : Infinity
      if (entry.at < Math.min(siteNext, htmlNext)) {
        swapLiveStep(entry, { undoing: false })
        return
      }
    }
    redoDraftStep()
  }

  async function loadIntoDraft(request) {
    const sameDraft = (before, after) => before.schema === after.schema &&
      before.html === after.html && before.metadata === after.metadata && before.codeDrafts === after.codeDrafts
    const flushDrafts = () => {
      flushSync(() => saveLifecycleRef.current.flushWorkspaceDrafts())
      return saveLifecycleRef.current.historyDraftSnapshot()
    }
    try {
      return await editorSave.run(async () => {
        if (leftEditorRef.current) return null
        // A save/load pair can race with typing at either request boundary.
        // Retry only a bounded number of times; never replace a newer draft.
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const beforeSave = flushDrafts()
          if (beforeSave.unsaved) {
            // Already inside the queue: calling save() here would deadlock.
            await saveLifecycleRef.current.performSave()
            if (leftEditorRef.current) return null
            if (!sameDraft(beforeSave, flushDrafts())) continue
          }
          const beforeRestore = saveLifecycleRef.current.historyDraftSnapshot()
          const fresh = await request()
          if (leftEditorRef.current) return null
          // The server has moved to this revision even when newer local work
          // prevents us from applying the response. Its next save must use it.
          if (Number.isInteger(fresh?.revision)) conflict.baseRevisionRef.current = fresh.revision
          if (!sameDraft(beforeRestore, flushDrafts())) {
            useEditorStore.setState({ dirty: true })
            markHtmlDirty()
            markMetaDirty()
            continue
          }
          // Render the loaded document before the next queued save captures it.
          // It is the draft now; what visitors see changes when it is sent live.
          flushSync(() => saveLifecycleRef.current.applyHistoryRestore(fresh))
          return fresh
        }
        throw new Error(t('Your work kept changing while the save was loading. Nothing on screen was replaced. Try loading again when you finish editing.'))
      })
    } catch (e) {
      if (leftEditorRef.current) return null
      setAutoSaveState('error')
      if (isSiteChanged(e)) {
        conflict.refuse()
        return null
      }
      throw e
    }
  }

  function discardAndLeave() {
    sessionRecovery.clearRestored()
    leaveGuard.finish({ discard: true })
  }

  function restoreRecovery() {
    const draft = sessionRecovery.draft
    if (!draft) return
    setPageHtmlMap(loadSchema(draft.schema))
    useEditorStore.setState({ dirty: true })
    if (draft.schema.pages.some((page) => page.id === draft.currentPageId)) {
      useEditorStore.getState().selectPage(draft.currentPageId)
    }
    useEditorStore.getState().setViewport(readLastViewport())
    setTitle(typeof draft.title === 'string' ? draft.title : title)
    setCategory(typeof draft.category === 'string' ? draft.category : category)
    setTagsText(typeof draft.tagsText === 'string' ? draft.tagsText : tagsText)
    markMetaDirty()
    markHtmlDirty()
    const codeDrafts = draft.codeDrafts || {}
    setComponentSourceDrafts(codeDrafts)
    if (Object.keys(codeDrafts).length) {
      setCanvasMode('source')
    }
    sessionRecovery.restored()
    setWorkspaceSession((session) => session + 1)
  }

  // When the save meets a conflict, "Save mine anyway" saves and leaves too,
  // instead of asking again whether to save.
  function saveAndLeave() {
    return conflict.saveThen(() => save(), () => leaveGuard.finish())
  }

  const guardedBack = () => leaveGuard.request(goBack)

  // A file or template can finish loading after the user switched pages,
  // typed into the workspace, or picked something else. The confirmation
  // only covered the original draft. Include typing ahead of the HTML map.
  // The check says so on the page it refuses; `silent` only asks.
  const pageLoadRef = useRef(0)
  function beginPageLoad() {
    const request = ++pageLoadRef.current
    const { schema } = useEditorStore.getState()
    const map = latestHtmlMapRef.current
    const drafts = componentSourceDraftsRef.current
    const documentNow = () => workspaceRef.current?.getHtml?.() ?? (map[currentPageId] || '')
    const html = documentNow()
    return ({ silent = false } = {}) => {
      if (leftEditorRef.current || pageLoadRef.current !== request) return false
      const state = useEditorStore.getState()
      if (state.currentPageId === currentPageId && state.schema === schema &&
          latestHtmlMapRef.current === map && componentSourceDraftsRef.current === drafts && documentNow() === html) return true
      if (!silent) setError(t('The page changed while loading. Your edits were kept. Try again.'))
      return false
    }
  }

  function confirmReplacement(message) {
    const savingMode = autoSaveEnabled ? t('Changes save automatically') : t('Manual save only')
    return window.confirm(`${message}\n\n${savingMode}`)
  }

  function confirmFileLink(name) {
    return confirmReplacement(t('Load "{name}" into the editor and keep it linked? Every Save will also update the file on disk.', { name }))
  }

  // Pick an .html file from disk, load it into the editor, and keep the
  // handle so every Save writes back to it (Chromium only).
  async function openAndLinkLocalFile() {
    const canApply = beginPageLoad()
    try {
      const picked = await openLocalHtmlFile()
      if (!canApply() || !confirmFileLink(picked.name)) return
      applyHtmlPage(currentPageId, picked.html, { reseedWorkspace: true })
      linkLocalFile(picked.handle, picked.name)
    } catch (e) {
      if (!isPickerCancel(e)) setError(t('Could not open the file: {error}', { error: e?.message || e }))
    }
  }

  // Export the current HTML: Chromium gets a real "Save As" whose handle is
  // kept linked for future saves; other browsers get a plain download.
  async function exportHtmlToDisk() {
    const html = workspaceRef.current?.getHtml?.() ?? siteHtml
    if (!html) return
    if (!supportsLocalFiles()) {
      downloadHtmlFile(html, `${slug || 'index'}.html`)
      return
    }
    try {
      const saved = await saveAsLocalHtmlFile(html, localFile?.name || `${slug || 'index'}.html`)
      linkLocalFile(saved.handle, saved.name)
    } catch (e) {
      if (!isPickerCancel(e)) setError(t('Could not write the file: {error}', { error: e?.message || e }))
    }
  }

  async function previewCurrentSite() {
    const isSubPage = currentPageId && storePages[0]?.id && currentPageId !== storePages[0].id
    const hash = isSubPage ? `#${encodeURIComponent(currentPageId)}` : ''
    const previewUrlFor = (targetSlug) => `/site/${targetSlug}?draft=1${hash}`

    flushSync(() => saveLifecycleRef.current.flushWorkspaceDrafts())
    const needsSave =
      saveLifecycleRef.current.historyDraftSnapshot().unsaved ||
      saving ||
      autoSaveState === 'saving' ||
      !slug

    if (!needsSave) {
      window.open(previewUrlFor(slug), '_blank')
      return
    }

    // Enqueue the manual save BEFORE opening the preview tab: switching browser
    // focus to the new tab fires visibilitychange ("hidden"), and starting the
    // manual save first lets any queued auto-save see that everything was
    // already persisted and skip a duplicate round-trip.
    const savePromise = save()
    const previewWindow = window.open('', '_blank')
    if (previewWindow?.document) {
      try {
        const label = String(t('Loading preview…')).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]))
        previewWindow.document.open()
        previewWindow.document.write(
          `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>${label}</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:500 14px system-ui,sans-serif">${label}</body></html>`,
        )
        previewWindow.document.close()
      } catch {
        // Cross-origin or restricted window proxy: safe to ignore and navigate below.
      }
    }

    const data = await savePromise
    const nextSlug = data?.slug || slug
    if (!data || !nextSlug) {
      if (previewWindow && !previewWindow.closed) previewWindow.close?.()
      return
    }
    // Open the draft page (JavaScript running) — same behaviour as the
    // editor's View mode. The preview page still has a "Static preview"
    // toggle for inspecting the page with scripts disabled.
    const url = previewUrlFor(nextSlug)
    if (previewWindow && !previewWindow.closed) {
      if (typeof previewWindow.location?.replace === 'function') previewWindow.location.replace(url)
      else previewWindow.location.href = url
    } else if (!previewWindow) {
      window.open(url, '_blank')
    }
  }

  // Download the current design as a portable project file (.json) — the same
  // snapshot a save sends, so HTML pages go out with their current documents.
  function exportProject() {
    const { schema } = projectSnapshot(useEditorStore.getState().schema, liveHtmlMap())
    const blob = new Blob([JSON.stringify(schema, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slug || title || 'project'}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Convert the component design into a genuinely responsive HTML site (flexbox
  // rows + fluid container + @media breakpoints) and switch the editor to it.
  function convertToResponsiveHtml() {
    if (
      !window.confirm(
        t('Convert the design into a genuinely responsive HTML site? Your component design is kept (use "Remove HTML" to go back).'),
      )
    )
      return
    // schemaToResponsiveHtml always reads pages[0], but commitHtml writes the
    // result onto the CURRENT page — so handing it the whole schema turned any
    // page but the first into a copy of the home page. Wrap the page being
    // converted, the way the Code panel already does.
    const state = useEditorStore.getState()
    const page = state.schema.pages.find((p) => p.id === currentPageId) || state.schema.pages[0]
    applyHtmlPage(currentPageId, withoutBuilderShim(schemaToResponsiveHtml({ ...state.schema, pages: [page] }, title)), {
      reseedWorkspace: true,
    })
  }

  // The other direction: the HTML page is drawn in a hidden frame, and every
  // piece of it becomes a canvas block where the browser put it. The document
  // is kept with the page (htmlBackup), so "Back to the HTML page" brings it
  // back as it was, whatever has happened on the canvas since.
  const [convertingToCanvas, setConvertingToCanvas] = useState(false)
  // What the conversion is doing, for a page that takes a while to read.
  const [convertNote, setConvertNote] = useState('')
  // `pageId` is the open page, or the file that was right-clicked in the list.
  async function convertHtmlToCanvas(pageId = currentPageId) {
    if (convertingToCanvas) return
    flushWorkspaceDrafts()
    const currentMap = liveHtmlMap()
    const html = currentMap[pageId] || ''
    if (!html.trim()) return
    setConvertingToCanvas(true)
    setConvertNote(t('Reading the page…'))
    try {
      const [{ measureHtmlPage }, { canvasPageFromMeasured }] = await Promise.all([
        loadHtmlPageMeasure(),
        loadHtmlToCanvas(),
      ])
      const measured = await measureHtmlPage(html, {
        // A long page with many formulas takes a while to read and draw.
        timeout: 180000,
        onProgress: (done, total) => setConvertNote(t('Reading the page: part {done} of {total}…', { done, total })),
      })
      // The page stays editable while it is read, which can take a minute.
      // Blocks made from the text read at the start would leave out what was
      // typed since (only the kept HTML would have it), so stop instead.
      if (leftEditorRef.current) return
      // The workspace may now belong to a different page. Read and flush
      // through the current render so its text goes to the right page.
      saveLifecycleRef.current.flushWorkspaceDrafts()
      if ((saveLifecycleRef.current.liveHtmlMap()[pageId] || '') !== html) {
        setError(t('The page changed while it was being read, so nothing was changed. Convert it again.'))
        return
      }
      const result = canvasPageFromMeasured(measured)
      if (!result?.components.length) {
        setError(t('This page could not be read as blocks, so nothing was changed.'))
        return
      }
      const { report } = result
      const hidden = report.hidden
      const lines = [
        t('Turn this page into {count} canvas blocks that you can drag, resize and edit?', { count: report.native + report.html }),
        result.languages
          ? t('A button changes the words of the whole page ({names}). The canvas page keeps each version, and the same buttons switch between them.', { names: result.parts.map((part) => part.label).join(', ') })
          : result.partCount > 1 ? t('The page shows its content in {count} parts, one at a time. The canvas page does the same: its links switch between them.', { count: result.partCount }) : '',
        result.hiddenKeys.length > result.partCount - 1 ? t('What its buttons show and hide stays as it was: hidden until a button shows it.') : '',
        report.html ? t('{count} of them stay HTML blocks: the canvas has no block of its own for them (a table, a form, a video, or text with a link inside it).', { count: report.html }) : '',
        report.tooLarge ? t('{count} parts are too large to carry over and would be left out.', { count: report.tooLarge }) : '',
        report.scripts ? t('The page has scripts. They do not run on the canvas.') : '',
        report.scripts && measured && !measured.ranScripts ? t('The page could not be read with its scripts running, so what they show is missing. Keep this tab in view and try again.') : '',
        hidden ? t('{count} parts of the page are hidden until something shows them (another chapter, a closed menu, an answer). They are not put on the canvas; they stay in the HTML page that is kept.', { count: hidden }) : '',
        t('The HTML page is kept: "Back to the HTML page" in this menu brings it back as it is now.'),
      ].filter(Boolean)
      setConvertNote('')
      if (!window.confirm(lines.join('\n\n'))) return
      // One Undo step for the schema and the document together, as in
      // "Remove HTML". Re-read the live HTML map after async measurement and
      // confirm so concurrent edits on other pages are not overwritten.
      const state = useEditorStore.getState()
      const latestMap = saveLifecycleRef.current.liveHtmlMap()
      rememberHtmlForSchema(state.schema, latestMap)
      state.convertPageToCanvas(pageId, {
        ...result,
        htmlBackup: latestMap[pageId] || html,
        seoTitle: result.title,
        seoDescription: result.description,
        language: result.language,
        fontFaces: result.fontFaces,
        parts: result.parts,
        hiddenKeys: result.hiddenKeys,
      })
      const nextMap = { ...latestMap, [pageId]: '' }
      rememberHtmlForSchema(useEditorStore.getState().schema, nextMap)
      setPageHtmlMap(nextMap)
      markHtmlDirty()
      if (localFile?.pageId === pageId) unlinkLocalFile()
      setHtmlSelection(null)
      // Converted from the file list: the page that changed is the one shown.
      if (pageId !== useEditorStore.getState().currentPageId) useEditorStore.getState().selectPage(pageId)
    } catch (err) {
      // The reader is fetched on first use; a tab older than the last deploy
      // or a dropped connection cannot get it.
      if (!isChunkLoadError(err)) throw err
      setError(t('The page reader could not be loaded, so nothing was changed. Reload the page and try again.'))
    } finally {
      setConvertingToCanvas(false)
      setConvertNote('')
    }
  }

  function backToHtmlPage(pageId = currentPageId) {
    if (!window.confirm(t('Go back to the HTML page as it was before it became a canvas? (Undo brings the canvas back.)'))) return
    flushWorkspaceDrafts()
    const before = useEditorStore.getState().schema
    const currentMap = liveHtmlMap()
    rememberHtmlForSchema(before, currentMap)
    const backup = useEditorStore.getState().restoreHtmlBackup(pageId)
    if (!backup) return
    const nextMap = { ...currentMap, [pageId]: backup }
    rememberHtmlForSchema(useEditorStore.getState().schema, nextMap)
    setPageHtmlMap(nextMap)
    markHtmlDirty()
    setWorkspaceSession((session) => session + 1)
    if (pageId !== useEditorStore.getState().currentPageId) useEditorStore.getState().selectPage(pageId)
  }

  // Start this page as an empty HTML document: nothing on the page, only the
  // theme's colors and fonts ready for what gets added. The full starter site
  // is a template and lives in the template picker.
  // No confirm for an EMPTY page — there is nothing to lose there.
  async function startBlankHtml() {
    if (
      pageHasWork() &&
      !confirmReplacement(
        t('Start this page from an empty HTML document? Its current content is replaced (Undo brings it back).'),
      )
    )
      return
    const canApply = beginPageLoad()
    try {
      const { emptyHtmlDocument } = await loadHtmlTemplates()
      if (!canApply()) return
      const state = useEditorStore.getState()
      const page = state.schema.pages.find((p) => p.id === currentPageId)
      applyHtmlPage(currentPageId, emptyHtmlDocument(title || 'My Site', state.schema.theme, page?.language), { reseedWorkspace: true })
    } catch (err) {
      if (!isChunkLoadError(err)) throw err
      // Where the page has moved on, the failure of an old request is no news of it.
      if (canApply({ silent: true })) setError(t('The empty HTML page could not be loaded, so nothing was changed. Check your connection and try again.'))
    }
  }

  // Apply the AI wizard's generated site: the active page becomes an HTML
  // page holding the document, and the answers seed the publish metadata
  // (title always follows the brand the user typed; category/tags only fill
  // in when still at their defaults, so they never clobber a curated setup).
  // Both "apply a template" and "apply the wizard's site" switch the page to
  // HTML mode. Guarding on siteHtml alone missed the case that matters most:
  // a page with a full COMPONENT design has no HTML yet, so the swap happened
  // with no confirmation at all. The design survives in the schema (Remove
  // HTML brings it back), but it should still be the user's call.
  function pageHasWork() {
    if ((workspaceRef.current?.getHtml?.() ?? siteHtml).trim()) return true
    const state = useEditorStore.getState()
    const page = state.schema.pages.find((p) => p.id === currentPageId)
    return (page?.components || []).length > 0
  }

  function applyWizardSite({ html, title: nextTitle, category: nextCategory, tags: nextTags }) {
    if (
      pageHasWork() &&
      !confirmReplacement(
        t('Replace this page with the AI-generated site? Undo brings the old page back.'),
      )
    )
      return
    setWizardOpen(false)
    applyHtmlPage(currentPageId, html, { reseedWorkspace: true })
    if (nextTitle?.trim()) changeTitle(nextTitle.trim())
    if (nextCategory && category === 'other') changeCategory(nextCategory)
    if (nextTags?.length && parseDiscoveryTags(tagsText).length === 0) {
      changeTagsText(nextTags.slice(0, 8).join(', '))
    }
  }

  // Load a ready-made responsive template as the ACTIVE page's HTML.
  async function pickTemplate(tpl, contentLanguage = 'en') {
    setTemplateOpen(false)
    if (
      pageHasWork() &&
      !confirmReplacement(
        t('Start from the “{name}” template? This page’s current content changes (Undo brings it back).', { name: t(tpl.name) }),
      )
    )
      return
    const canApply = beginPageLoad()
    const built = tpl.build(title || 'My Site', useEditorStore.getState().schema.theme)
    const localized = contentLanguage === 'en'
      ? built
      : (await import('../utils/templateLocalization.js')).localizeTemplateHtml(built, contentLanguage)
    if (canApply()) applyHtmlPage(currentPageId, localized, { reseedWorkspace: true })
  }

  // Unified importer for an HTML file, a project folder (HTML + CSS), or a
  // project .json. Used by the menu inputs and by drag-and-drop.
  async function importFiles(fileList, handlePromise = null) {
    const files = [...(fileList || [])].filter(Boolean)
    if (!files.length) return
    const htmls = files.filter((f) => /\.html?$/i.test(f.name))
    const jsons = files.filter((f) => /\.json$/i.test(f.name))
    if (!htmls.length && !jsons.length) {
      setError(t('Drop an HTML file, a project folder, or a project .json.'))
      return
    }
    const canApply = beginPageLoad()
    try {
      const handle = handlePromise && htmls.length ? await handlePromise : null
      if (handlePromise && !canApply()) return
      const link = handle?.kind === 'file' && /\.html?$/i.test(handle.name)
      // A dropped file with a handle has the same write-back behaviour
      // as one opened with the picker, even on an empty page.
      if (link) {
        if (!confirmFileLink(handle.name)) return
      } else if (!htmls.length || pageHasWork()) {
        const message = htmls.length
          ? t('Replace this page with the imported HTML? You can undo this change.')
          : t('Replace the current design with the imported project? You can undo this change.')
        if (!confirmReplacement(message)) return
      }
      setError('')
      if (htmls.length) {
        // Keep the HTML exactly as-is (with its JavaScript). This page becomes
        // an HTML page: viewed/edited in the embedded workspace and published
        // inside a sandboxed iframe so its JS runs.
        const { htmlFilesToDocument } = await loadHtmlFiles()
        const nextHtml = await htmlFilesToDocument(files)
        if (!canApply()) return
        applyHtmlPage(currentPageId, nextHtml, { reseedWorkspace: true })
        if (link) linkLocalFile(handle, handle.name)
        return
      }
      const text = await jsons[0].text()
      if (!canApply()) return
      const raw = JSON.parse(text)
      const schemaBefore = useEditorStore.getState().schema
      const htmlBefore = liveHtmlMap()
      const importedHtml = importSchema(raw)
      if (importedHtml) {
        // The project brings every page's document with it. This used to set
        // an EMPTY map, so imported HTML pages opened blank and the next save
        // wrote '' over them.
        rememberHtmlForSchema(schemaBefore, htmlBefore)
        rememberHtmlForSchema(useEditorStore.getState().schema, importedHtml)
        setPageHtmlMap(importedHtml)
        setComponentSourceDrafts({})
        setHtmlSelection(null)
        setSpotlightElement(null)
        if (localFile) unlinkLocalFile()
        setHtmlPast([])
        setHtmlFuture([])
        markHtmlDirty()
        setWorkspaceSession((session) => session + 1)
        return
      }
      setError(t('Could not import: no usable design found in those files.'))
    } catch (err) {
      // Where the page has moved on, the failure of an old request is no news of it.
      if (canApply({ silent: true })) setError(t('Import failed: {error}', { error: err.message }))
    }
  }

  async function onDropFiles(e) {
    e.preventDefault()
    setDragOver(false)
    const items = [...(e.dataTransfer?.items || [])].filter((i) => i.kind === 'file')
    const files = e.dataTransfer?.files
    // Chromium hands out a real file handle on drop — grab it SYNCHRONOUSLY
    // (items are neutered once the event ends) so a single dropped .html
    // stays linked and Save writes back to the original file on disk.
    const handlePromise =
      items.length === 1 && typeof items[0].getAsFileSystemHandle === 'function'
        ? items[0].getAsFileSystemHandle().catch(() => null)
        : null
    if (!files?.length) return
    await importFiles(files, handlePromise)
  }

  const currentPageIndex = Math.max(0, storePages.findIndex((p) => p.id === currentPageId))
  const currentPage = storePages[currentPageIndex] || storePages[0]
  // Motion (reveal + hover) lives in the export layer, so a page that uses it
  // must render View through the export iframe — otherwise the plain React
  // preview would show it static, disagreeing with the published page.
  const componentViewNeedsIframe =
    hasFixedComponent(currentPage?.components) || pageHasMotion(currentPage) || pageHasShow(currentPage)
    || Boolean(customCss?.trim() || customJs?.trim())
  // A site with a light/dark switch: View draws both palettes, as published.
  const componentColorMode = useMemo(
    () => (!loading && !loadFailed && !isMobileEditor && currentPage
      ? viewColorMode({ theme, colorMode: colorModeSetting, pages: storePages }, currentPage, colorModePreview)
      : null),
    [loading, loadFailed, isMobileEditor, theme, colorModeSetting, storePages, currentPage, colorModePreview],
  )
  // Built only while it is on screen (View, or full screen). It is the whole
  // page as an export, and this used to run on every render of the editor —
  // every keystroke in Edit — for any page with motion or a pinned block.
  const componentViewShown =
    !loading && !loadFailed && !isMobileEditor && !currentPageIsHtml && (canvasMode === 'view' || fullscreen)
  // The parts of a page shown a part at a time (utils/pageShow.js).
  const currentParts = currentPage && !currentPageIsHtml ? pageParts(currentPage) : []
  const componentViewHtml = useMemo(
    () => (componentViewShown && componentViewNeedsIframe && currentPage
      ? schemaToSingleHtml(
          {
            theme,
            customCss,
            customJs,
            // The page's own fonts are written into the frame: it does not see
            // the editor's.
            fontFaces: siteFontFaces,
            pages: [currentPage],
          },
          title || currentPage.name || 'My Site',
          // Inside the phone mockup a desktop scrollbar would steal layout width
          // from the design and look nothing like a phone.
          { overlayScrollbars: viewport === 'mobile', colorMode: componentColorMode },
        )
      : ''),
    [
      componentViewShown,
      componentViewNeedsIframe,
      currentPage,
      theme,
      customCss,
      customJs,
      siteFontFaces,
      title,
      viewport,
      componentColorMode,
    ],
  )

  if (loading) {
    return <ScreenWait>{t('Loading editor...')}</ScreenWait>
  }

  if (loadFailed) {
    return (
      <div className="studio-shell flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--studio-shell)] p-6 text-center text-[var(--studio-text)]">
        <p role="alert" className="max-w-md text-sm text-[var(--studio-danger)]">
          {error || t('Something went wrong.')}
        </p>
        <button type="button" onClick={goBack} className="ms-btn ms-btn-secondary">
          {t('Go back')}
        </button>
      </div>
    )
  }

  const leaveDialog = (
    <>
      <RecoveryDialog open={!!sessionRecovery.draft} reason={sessionRecovery.draft?.reason} onRestore={restoreRecovery} onDiscard={sessionRecovery.discard} />
      <SiteConflictDialog
        open={conflict.open}
        onReload={() => {
          leaveGuard.allowUnload()
          window.location.reload()
        }}
        onOverwrite={() => conflict.overwrite((publish, goLive) => save(publish, { force: true, goLive }))}
      />
      <UnsavedLeaveDialog
      open={leaveGuard.promptOpen && !conflict.open}
      saving={saving}
      onSave={saveAndLeave}
      onDiscard={discardAndLeave}
      onStay={leaveGuard.stay}
      />
    </>
  )

  // Phones are intentionally preview-only. Rendering this branch before the
  // DnD context, side rails, source tools, and editing canvas keeps the mobile
  // experience focused on the actual visitor result instead of compressing a
  // desktop authoring tool into a narrow screen.
  if (isMobileEditor) {
    return (
      <>
        <MobileEditorPreview
          title={title}
          slug={slug}
          published={published}
          pages={storePages}
          currentPageId={currentPageId}
          pageHtmlMap={pageHtmlMap}
          theme={theme}
          colorModeSetting={colorModeSetting}
          customCss={customCss}
          customJs={customJs}
          fontFaces={siteFontFaces}
          error={error}
          onSelectPage={switchToPage}
          onBack={guardedBack}
        />
        {leaveDialog}
      </>
    )
  }

  // One zoom control, shown in the stage bar or, where the bar is short of
  // room, in its ⋯ menu.
  const canvasZoomControl = (
    <CanvasZoomControl
      zoom={canvasZoom}
      fitScale={canvasFitScale}
      onZoom={setCanvasZoom}
      fullscreen={fullscreen}
      onToggleFullscreen={() => toggleFullscreen(canvasStageRef.current)}
    />
  )
  const curW = viewport === 'mobile' ? mobileW : pcWidth
  const curFold = viewport === 'mobile' ? mobileFold : pcFold
  const savedPresetId = viewport === 'mobile' ? currentPage?.mobilePresetId : currentPage?.canvasPresetId
  const curPreset = resolveCanvasPreset(viewport, curW, curFold, savedPresetId)

  function toggleLaptopFrame() {
    workspaceRef.current?.prepareFrameChange?.()
    setLaptopFrameEnabled((enabled) => {
      const next = !enabled
      try { localStorage.setItem(LAPTOP_FRAME_KEY, next ? '1' : '0') } catch { /* ignore */ }
      return next
    })
  }

  function toggleBrowserFrame() {
    setBrowserFrameEnabled((enabled) => {
      const next = !enabled
      try { localStorage.setItem(BROWSER_FRAME_KEY, next ? '1' : '0') } catch { /* ignore */ }
      return next
    })
  }

  function toggleLiveCode() {
    setLiveCodeEnabled((enabled) => {
      const next = !enabled
      try { localStorage.setItem(LIVE_CODE_KEY, next ? '1' : '0') } catch { /* ignore */ }
      return next
    })
  }

  function changeLiveCodeHold(ms) {
    setLiveCodeHold(ms)
    try { localStorage.setItem(LIVE_CODE_HOLD_KEY, String(ms)) } catch { /* ignore */ }
  }

  // Clicking a ticker card: open the file it was read from and put the changed
  // line on screen. The line is found by its TEXT first — the Source panel and
  // the ticker read the same document, but a redraw in between could shift a
  // number, and landing on the wrong line is worse than not scrolling.
  function openLiveCodeSource(target) {
    if (currentPageIsHtml) {
      workspaceRef.current?.revealSource?.(target)
      return
    }
    switchCanvasMode('source')
    window.setTimeout(() => codePanelRef.current?.revealCode?.(target), 60)
  }

  const liveCodeControls = (
    <div className="space-y-1">
      <button
        type="button"
        aria-pressed={liveCodeEnabled}
        onClick={toggleLiveCode}
        className={`studio-menu-item ${liveCodeEnabled ? 'bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]' : ''}`}
      >
        <CodeIcon size={13} /> {t('Live code')}
        <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide opacity-70">
          {liveCodeEnabled ? t('On') : t('Off')}
        </span>
      </button>
      {liveCodeEnabled && (
        <>
          <label className="flex items-center gap-2 px-1.5 text-[11px] text-[var(--studio-text-muted)]">
            <span className="shrink-0">{t('Show for')}</span>
            <select
              value={liveCodeHold}
              onChange={(event) => changeLiveCodeHold(Number(event.target.value))}
              className="studio-input min-w-0 flex-1 px-2 py-1 text-xs"
            >
              {LIVE_CODE_HOLDS.map(([ms, label]) => (
                <option key={ms} value={ms}>{ms ? label : t(label)}</option>
              ))}
            </select>
          </label>
          <p className="px-1.5 text-[10px] leading-snug text-[var(--studio-text-faint)]">
            {t('Click a card to open that line in Source; × closes it.')}
          </p>
        </>
      )}
    </div>
  )

  function applyCustomCanvasResolution() {
    const widthInput = resolutionWidthRef.current
    const heightInput = resolutionHeightRef.current
    const nextWidth = Number.parseInt(widthInput?.value || '', 10)
    const rawHeight = heightInput?.value?.trim() || ''
    const nextFold = rawHeight === '' ? 0 : Number.parseInt(rawHeight, 10)
    if (!Number.isFinite(nextWidth) || !Number.isFinite(nextFold)) {
      if (widthInput) widthInput.value = String(curW)
      if (heightInput) heightInput.value = curFold ? String(curFold) : ''
      return
    }
    setCanvasPreset({ width: nextWidth, fold: nextFold })
  }

  const hasUnsavedChanges = dirty || htmlDirty || metaDirty || workspaceDirty
  const saveStatus = autoSaveState === 'error'
    ? { label: t('Save failed'), tone: 'var(--studio-danger)' }
    : saving || autoSaveState === 'saving'
      ? { label: t('Saving…'), tone: 'var(--studio-text-faint)' }
      : hasUnsavedChanges
        ? { label: t('Unsaved'), tone: 'var(--studio-warning)' }
        : { label: t('Saved'), tone: 'var(--studio-success)' }
  const effectiveAiPanelLayout = isNarrow ? 'compact' : aiPanelLayout
  const aiWorkspaceOpen = aiOn && aiOpen && effectiveAiPanelLayout === 'workspace'
  const applyAiDocument = (html, targetPageId = currentPageId) => {
    const pageId = storePages.some((p) => p.id === targetPageId) ? targetPageId : currentPageId
    const targetPage = storePages.find((p) => p.id === pageId)
    if (targetPage && targetPage.mode !== 'html') {
      applyHtmlPage(pageId, html, { reseedWorkspace: true })
      if (pageId !== currentPageId) useEditorStore.getState().selectPage(pageId)
      return
    }
    const placed = pageId === currentPageId ? (workspaceRef.current?.applyAiHtml?.(html) ?? html) : html
    applyHtmlPage(pageId, placed)
  }

  return (
    <div className="studio-shell flex h-screen flex-col">
      {leaveDialog}
      {guestDialog}
      <header className="studio-topbar relative z-30 flex h-[52px] shrink-0 items-center gap-2 border-b px-3">
        <button
          type="button"
          onClick={guardedBack}
          title={t('Back to previous page')}
          aria-label={t('Back to previous page')}
          className="studio-icon-btn shrink-0"
        >
          <ArrowLeftIcon size={17} />
        </button>
        <Link
          to="/"
          onClick={(event) => { event.preventDefault(); leaveGuard.request(() => navigate('/')) }}
          title={t('Sitebuilder home')}
          // Its face is the letter S; that is all a screen reader would say.
          aria-label={t('Sitebuilder home')}
          className="brand-mark shrink-0"
          style={{ width: '1.75rem', height: '1.75rem', fontSize: '0.78rem', borderRadius: '8px', boxShadow: 'none' }}
        >S</Link>
        <div className="min-w-0">
          <input
            className={`block truncate border-0 bg-transparent p-0 text-sm font-semibold text-[var(--studio-text)] outline-none hover:text-[var(--studio-accent-hover)] ${published ? 'w-20 min-[1100px]:w-[150px]' : 'w-[150px]'}`}
            value={title}
            onChange={(event) => changeTitle(event.target.value)}
            aria-label={t('Site title')}
          />
          <div
            role="status"
            aria-live="polite"
            title={autoSaveState === 'error' && !autoSaveRefused ? t('Your latest changes are not saved yet. Trying again — or press Save.') : undefined}
            className="flex items-center gap-1.5 text-[10px] text-[var(--studio-text-muted)]"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: saveStatus.tone }} />
            <span className="truncate">{liveNote || saveStatus.label}</span>
            {currentPageIsHtml && localFile ? <span className="hidden xl:inline">· {localFile.name}</span> : null}
          </div>
        </div>

        <div className="ml-auto flex min-w-0 items-center gap-1">
          {aiOn && <AiBar open={aiOpen} onOpenChange={setAiOpen} />}
          <span className="mx-1 hidden h-5 w-px bg-[var(--studio-border)] lg:block" aria-hidden />
          <button type="button" onClick={undoStep} disabled={!livePast.length && !htmlPast.length && !canUndo && !(currentPageIsHtml && (htmlTyping || workspaceDirty))} title={t('Undo (Ctrl+Z)')} className="studio-icon-btn hidden md:inline-flex">
            <UndoIcon size={16} />
          </button>
          <button type="button" onClick={redoStep} disabled={!liveFuture.length && ((currentPageIsHtml && workspaceDirty) || (!htmlFuture.length && !canRedo))} title={t('Redo (Ctrl+Shift+Z)')} className="studio-icon-btn hidden md:inline-flex">
            <RedoIcon size={16} />
          </button>
          <button type="button" onClick={previewCurrentSite} disabled={saving} className="studio-btn hidden lg:inline-flex">
            <EyeIcon size={15} /> {t('Preview')}
          </button>
          {/* Where everyone looks for it — next to Save and Publish. It used
              to live inside a tab of the control centre, which is nowhere. */}
          <button
            type="button"
            onClick={() => { if (guestGate('share_link')) return; openSiteControlCenter('feedback') }}
            title={t('Share this project')}
            // A published site has more in this header; More actions has Share too.
            className={`studio-btn studio-btn-secondary ${published ? 'hidden min-[1100px]:inline-flex' : ''}`}
          >
            <LinkIcon size={14} /> <span className="hidden xl:inline">{t('Share')}</span>
          </button>
          <button type="button" onClick={() => save()} disabled={saving} aria-label={t('Save')} className="studio-btn studio-btn-secondary">
            <SaveIcon size={14} /> <span className="hidden xl:inline">{t('Save')}</span>
          </button>
          {/* Beside Save because it decides whether Save is needed at all. The
              History panel keeps the same switch; both drive one setting. */}
          <button
            type="button"
            role="switch"
            aria-checked={autoSaveEnabled}
            onClick={() => setAutoSaveEnabled((on) => !on)}
            title={autoSaveEnabled ? t('Changes save automatically') : t('Manual save only')}
            className="studio-btn studio-btn-secondary gap-2"
          >
            <span
              aria-hidden
              className={`relative h-4 w-7 shrink-0 rounded-full border transition ${
                autoSaveEnabled
                  ? 'border-[var(--studio-success)] bg-[var(--studio-success)]'
                  : 'border-[var(--studio-border-strong)] bg-[var(--studio-panel-raised)]'
              }`}
            >
              <span className={`absolute top-px h-3 w-3 rounded-full bg-white shadow-sm transition-[left] ${autoSaveEnabled ? 'left-[13px]' : 'left-px'}`} />
            </span>
            <span className="hidden min-[1440px]:inline">{t('Auto-save')}</span>
            <span className="sr-only min-[1440px]:hidden">{t('Auto-save')}</span>
          </button>
          {/* Draft and live are apart: saves change the draft, and visitors see
              the live version until the draft is sent live. */}
          {published && (
            <div role="radiogroup" aria-label={t('Version shown')} onKeyDown={moveInRadioGroup} className="studio-segment shrink-0">
              {[[false, t('Draft')], [true, t('Live')]].map(([live, label]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={viewLive === live}
                  tabIndex={viewLive === live ? 0 : -1}
                  onClick={() => setViewLive(live)}
                  className={`studio-segment-btn ${viewLive === live ? 'studio-segment-btn-active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {published && (
            <button
              type="button"
              onClick={() => save(true, { goLive: true })}
              disabled={saving}
              className={`shrink-0 whitespace-nowrap ${draftAhead ? 'studio-btn studio-btn-primary' : 'studio-btn studio-btn-secondary'}`}
              title={draftAhead ? t('The draft has changes that are not live yet.') : t('The live site shows the draft.')}
              aria-label={t('Send draft live')}
            >
              <UploadIcon size={15} className="min-[1100px]:hidden" />
              <span className="hidden min-[1100px]:inline">{t('Send draft live')}</span>
            </button>
          )}
          <button type="button" data-tour="publish" onClick={() => {
            if (!published && guestGate('publish')) return
            // Taking a site down breaks its address for everyone who has it.
            if (published && !window.confirm(t('Take this site offline? Its address will stop working for visitors until you publish it again.'))) return
            save(!published, { goLive: !published })
          }} disabled={saving} className={published ? 'studio-btn studio-btn-secondary' : 'studio-btn studio-btn-primary'} title={published ? t('Unpublish') : t('Publish')}>
            {published ? t('Published') : t('Publish')}
          </button>

          <div className="relative">
            <button
              ref={moreBtnRef}
              type="button"
              onClick={() => { anchorMenu('more', moreBtnRef); setAccountOpen(false); setMoreOpen((open) => !open) }}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              data-tour="more"
              title={t('More actions')}
              aria-label={t('More actions')}
              className={`studio-icon-btn ${moreOpen ? 'bg-[var(--studio-control-hover)] text-[var(--studio-text)]' : ''}`}
            >
              <MoreHorizontalIcon size={18} />
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} />
                <div style={{ position: 'fixed', top: menuPos.more?.top, right: menuPos.more?.right }} className="studio-menu z-50 max-h-[calc(100vh-70px)] w-72 overflow-y-auto p-1.5">
                  {aiOn && <button type="button" onClick={() => { setMoreOpen(false); setWizardOpen(true) }} className="studio-menu-item font-semibold text-[var(--studio-accent-hover)]"><SparklesIcon size={15} /> {t('AI Site Wizard')}</button>}
                  <button type="button" onClick={() => { setMoreOpen(false); if (guestGate('share_link')) return; openSiteControlCenter('feedback') }} className="studio-menu-item"><LinkIcon size={15} /> {t('Share this project')}</button>
                  <button type="button" onClick={() => { setMoreOpen(false); openSiteControlCenter() }} className="studio-menu-item"><CogIcon size={15} /> {t('Site control center')}</button>
                  <div className="studio-divider my-1 border-t" />
                  <button type="button" onClick={() => { setMoreOpen(false); setTemplateOpen(true) }} className="studio-menu-item">{t('Choose a template...')}</button>
                  <button type="button" onClick={() => { setMoreOpen(false); startBlankHtml() }} className="studio-menu-item">{t('Start blank HTML')}</button>
                  {!currentPageIsHtml && <button type="button" onClick={() => { setMoreOpen(false); convertToResponsiveHtml() }} className="studio-menu-item">{t('Convert to responsive HTML')}</button>}
                  {currentPageIsHtml && siteHtml.trim() && <button type="button" disabled={convertingToCanvas} onClick={() => { setMoreOpen(false); convertHtmlToCanvas(currentPageId) }} className="studio-menu-item disabled:opacity-40">{t('Convert to canvas blocks')}</button>}
                  {!currentPageIsHtml && (currentPage?.htmlBackup || '').trim() && <button type="button" onClick={() => { setMoreOpen(false); backToHtmlPage(currentPageId) }} className="studio-menu-item">{t('Back to the HTML page')}</button>}
                  {supportsLocalFiles() && <button type="button" onClick={() => { setMoreOpen(false); openAndLinkLocalFile() }} className="studio-menu-item">{t('Open & link HTML file...')}</button>}
                  {[['HTML file...', htmlInputRef], ['Project folder...', folderInputRef], ['Project JSON...', jsonInputRef]].map(([label, ref]) => (
                    <button key={label} type="button" onClick={() => { setMoreOpen(false); ref.current?.click() }} className="studio-menu-item">{t(label)}</button>
                  ))}
                  <button type="button" onClick={() => { setMoreOpen(false); currentPageIsHtml ? exportHtmlToDisk() : exportProject() }} className="studio-menu-item">{t(currentPageIsHtml ? 'Export HTML…' : 'Export project (.json)')}</button>
                  {currentPageIsHtml && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false)
                        if (!window.confirm(t('Remove this page HTML and switch it back to the component canvas? (Undo brings the HTML back.)'))) return
                        flushWorkspaceDrafts()
                        // Removing HTML changes the schema mode and its external
                        // document together. Bind both maps to that one store
                        // history entry so one Undo restores the whole page.
                        const before = useEditorStore.getState().schema
                        const currentMap = liveHtmlMap()
                        rememberHtmlForSchema(before, currentMap)
                        setPageMode(currentPageId, 'empty')
                        const nextMap = { ...currentMap, [currentPageId]: '' }
                        rememberHtmlForSchema(useEditorStore.getState().schema, nextMap)
                        setPageHtmlMap(nextMap)
                        markHtmlDirty()
                        if (localFile?.pageId === currentPageId) unlinkLocalFile()
                        setHtmlSelection(null)
                      }}
                      className="studio-menu-item text-[var(--studio-danger)]"
                    >{t('Remove HTML')}</button>
                  )}
                  <div className="studio-divider my-1 border-t" />
                  <div className="space-y-2 px-2 py-1.5">
                    <select value={category} onChange={(event) => changeCategory(event.target.value)} aria-label={t('Category')} className="studio-input w-full px-2 py-1.5 text-xs capitalize">
                      {DISCOVERY_CATEGORIES.map((item) => <option key={item} value={item}>{t(item.charAt(0).toUpperCase() + item.slice(1))}</option>)}
                    </select>
                    <input value={tagsText} onChange={(event) => changeTagsText(event.target.value)} aria-label={t('Tags')} placeholder={t('Comma-separated tags for discovery')} className="studio-input w-full px-2 py-1.5 text-xs" />
                  </div>
                  <div className="studio-divider my-1 border-t" />
                  <button type="button" onClick={() => { setMoreOpen(false); setHistoryOpen(true) }} disabled={saving} className="studio-menu-item disabled:opacity-40"><ClockIcon size={15} /> {t('History')}</button>
                  <button type="button" onClick={() => { setMoreOpen(false); setTourOpen(true) }} className="studio-menu-item"><LightbulbIcon size={15} /> {t('Take the tour')}</button>
                  <button type="button" onClick={() => { setMoreOpen(false); setShortcutsOpen(true) }} className="studio-menu-item"><KeyboardIcon size={15} /> {t('Shortcuts')}</button>
                  <button type="button" onClick={() => { setMoreOpen(false); setNotesOpen(true) }} className="studio-menu-item"><NoteIcon size={15} /> {t('Notes')}</button>
                </div>
              </>
            )}
          </div>

          <div className="relative">
            <button
              ref={accountBtnRef}
              type="button"
              onClick={() => { anchorMenu('account', accountBtnRef); setMoreOpen(false); setAccountOpen((open) => !open) }}
              title={t('Your profile')}
              // Its face is one letter; a screen reader would say just that.
              aria-label={t('Your profile')}
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--studio-accent-soft)] text-xs font-bold text-[var(--studio-accent-hover)]"
            >
              {(accountName(authUser, t) || '?').trim().charAt(0).toLocaleUpperCase()}
            </button>
            {accountOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setAccountOpen(false)} />
                <div style={{ position: 'fixed', top: menuPos.account?.top, right: menuPos.account?.right }} className="studio-menu z-50 w-64 p-2">
                  <div className="px-2 py-1.5">
                    <div className="truncate text-sm font-semibold">{accountName(authUser, t, t('Your profile'))}</div>
                    <div className="text-[11px] text-[var(--studio-text-muted)]">{t('Appearance')}</div>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--studio-control)] p-1">
                    {[
                      ['light', 'Light', SunIcon],
                      ['dark', 'Dark', MoonIcon],
                      ['system', 'System', MonitorIcon],
                    ].map(([value, label, ThemeIcon]) => (
                      <button key={value} type="button" onClick={() => setUiThemePreference(value)} title={t(label)} className={`flex flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[10px] font-medium ${uiThemePreference === value ? 'bg-[var(--studio-panel-raised)] text-[var(--studio-accent-hover)] shadow-sm' : 'text-[var(--studio-text-muted)] hover:text-[var(--studio-text)]'}`}>
                        <ThemeIcon size={14} /> {t(label)}
                      </button>
                    ))}
                  </div>
                  <label className="mt-2 flex items-center justify-between gap-3 px-2 py-1.5 text-xs text-[var(--studio-text-muted)]">
                    {t('Language')}
                    <select value={language} onChange={(event) => setLanguage(event.target.value)} className="studio-input px-2 py-1 text-xs font-semibold"><option value="tr">TR</option><option value="en">EN</option></select>
                  </label>
                  <div className="studio-divider my-1 border-t" />
                  <button type="button" onClick={() => { setAccountOpen(false); leaveGuard.request(() => navigate('/profile')) }} className="studio-menu-item">{t('Your profile')}</button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(event) => {
          importFiles(event.target.files)
          event.target.value = ''
        }}
        className="hidden"
      />
      <input
        ref={htmlInputRef}
        type="file"
        accept=".html,.htm"
        multiple
        onChange={(event) => {
          importFiles(event.target.files)
          event.target.value = ''
        }}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        directory=""
        onChange={(event) => {
          importFiles(event.target.files)
          event.target.value = ''
        }}
        className="hidden"
      />

      {moderationBlocked && (
        <div role="status" className="studio-status-warning border-b px-4 py-2 text-sm">
          {t('A moderator has taken this site down. You can keep editing it, but it stays off Explore and its public address until the takedown is lifted.')}
        </div>
      )}

      {convertNote && (
        <div role="status" className="border-b border-[var(--studio-border)] bg-[var(--studio-panel-muted)] px-4 py-2 text-sm text-[var(--studio-text)]">
          {convertNote}
        </div>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 bg-red-50 px-4 py-2 text-sm text-red-600">
          <span className="min-w-0 flex-1">{error}</span>
          {sessionRecovery.lost && (
            <button
              type="button"
              onClick={exportProject}
              className="shrink-0 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              {t('Export project (.json)')}
            </button>
          )}
        </div>
      )}

      <DndContext
        sensors={sensors}
        accessibility={dragAccessibility}
        collisionDetection={nestedFirstCollision}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
      >
        <div
          className="relative flex flex-1 overflow-hidden"
          onDragOver={(e) => {
            if (e.dataTransfer?.types?.includes('Files')) {
              e.preventDefault()
              setDragOver(true)
            }
          }}
          onDragLeave={(e) => {
            if (e.target === e.currentTarget) setDragOver(false)
          }}
          onDrop={onDropFiles}
        >
          {viewLive && published && (
            <LiveVersionView
              slug={slug}
              liveAt={liveAt}
              draftAhead={draftAhead}
              busy={liveBusy || saving}
              onCopyToDraft={copyLiveToDraft}
              onBackToDraft={() => setViewLive(false)}
            />
          )}
          {currentPageIsHtml ? (
            <>
              {/* Left rail: VS Code-style Files tab (pages as .html files) +
                  the component palette. Picking a palette item splices that
                  component's snippet into the document where the user points. */}
              {!aiWorkspaceOpen && <RailSlot
                side="left"
                label={t('Files')}
                open={leftOpen}
                narrow={isNarrow}
                onOpen={() => setRail('left', true)}
                onClose={() => setRail('left', false)}
              >
                <Sidebar
                  key="html-rail"
                  onPickComponent={(type, html, options) => { setPendingType(type); setPendingHtml(html || null); setPendingAtEnd(!!options?.atEnd) }}
                  onCollapse={() => setRail('left', false)}
                  // In HTML mode the Animation tab acts on the element selected in
                  // the document, not on a schema component — without this it had
                  // nothing to apply to and said so forever.
                  htmlMotion={{
                    info: htmlSelection,
                    onApply: (patch) => workspaceRef.current?.applyMotionToSelected?.(patch),
                  }}
                  filesPanel={
                    <PageFilesPanel
                      mode="html"
                      htmlMap={pageHtmlMap}
                      linkArmed={linkArmed}
                      onLinkToPage={(pid) => workspaceRef.current?.bindSourceToPage?.(pid)}
                      onSelect={switchToPage}
                      onBeforePageChange={flushWorkspaceDrafts}
                      onActiveClick={() => workspaceRef.current?.toggleSource?.()}
                      onImportInto={importHtmlIntoPage}
                      liveStates={liveStates}
                      privatePages={privatePages}
                      onSendLive={sendFileLive}
                      onSetHidden={setFileHidden}
                      onConvertToCanvas={convertHtmlToCanvas}
                      onBackToHtml={backToHtmlPage}
                    />
                  }
                />
              </RailSlot>}
              {/* The workspace renders for EMPTY pages too — same toolbar and
                  chrome, with the starter card where the page would show. */}
              <ChunkErrorBoundary fallback={<PanelFallback />}>
                <HtmlWorkspace
                  key={`${currentPageId}:${workspaceSession}`}
                  ref={workspaceRef}
                  onTypingChange={setHtmlTyping}
                  persistKey={id}
                  html={siteHtml}
                  colorMode={currentPage ? viewColorMode({ theme, colorMode: colorModeSetting, pages: storePages }, currentPage, colorModePreview, pageHtmlMap) : null}
                  liveCode={liveCodeEnabled}
                  liveCodeHold={liveCodeHold}
                  liveCodeControls={liveCodeControls}
                  deviceId={htmlDevice}
                  landscape={htmlLandscape}
                  fullscreen={fullscreen}
                  onToggleFullscreen={toggleFullscreen}
                  deviceControls={
                    <>
                      {/* The narrowest bars (a 1024px window with both rails
                          open) keep the device picker alone: it lists both
                          sides, and a phone picked there switches to Mobile. */}
                      <div className="studio-segment hidden shrink-0 @[480px]:inline-flex">
                        <button
                          onClick={() => { chooseHtmlDevice(readHtmlDevice('pc')); setHtmlLandscape(false) }}
                          className={
                            !isMobileDevice(htmlDevice)
                              ? 'studio-segment-btn studio-segment-btn-active'
                              : 'studio-segment-btn'
                          }
                        >
                          <SwitchLabel icon={DEVICE_ICONS.pc} collapse="device">{t('PC')}</SwitchLabel>
                        </button>
                        <button
                          onClick={() => chooseHtmlDevice(readHtmlDevice('mobile'))}
                          className={
                            isMobileDevice(htmlDevice)
                              ? 'studio-segment-btn studio-segment-btn-active'
                              : 'studio-segment-btn'
                          }
                        >
                          <SwitchLabel icon={DEVICE_ICONS.mobile} collapse="device">{t('Mobile')}</SwitchLabel>
                        </button>
                      </div>
                      <DevicePicker
                        items={DEVICES}
                        value={htmlDevice}
                        onPick={chooseHtmlDevice}
                        laptopFrame={laptopFrameEnabled}
                        onLaptopFrameToggle={toggleLaptopFrame}
                        collapse
                      />
                    </>
                  }
                  browserFrame={browserFrameEnabled}
                  laptopFrame={laptopFrameEnabled}
                  onBrowserFrameToggle={toggleBrowserFrame}
                  browserSiteTitle={title}
                  browserFavicon={siteOptions?.seo?.favicon || siteOptions?.favicon || ''}
                  browserAddress={currentPage.canonicalUrl || customDomain || `${slug || 'preview'}.sitebuilder.local`}
                  browserPages={storePages}
                  browserCurrentPageId={currentPageId}
                  onBrowserPageSelect={switchToPage}
                  onBrowserPageEdit={editBrowserPage}
                  onBrowserFaviconEdit={editBrowserFavicon}
                  onBrowserAddressChange={changeBrowserAddress}
                  fileName={
                    (localFile?.pageId === currentPageId && localFile?.name) ||
                    pageFileName(currentPage, currentPageIndex === 0, storePages)
                  }
                  onCommit={(h) => commitHtml(h)}
                  onRequestSave={() => save()}
                  onDraftDirtyChange={setWorkspaceDirty}
                  onElementSelect={setHtmlSelection}
                  onSpotlight={(el) => setSpotlightElement((current) => toggleSpotlightTarget(current, el))}
                  onShare={(el) => { if (guestGate('share')) return; setShareElement(el) }}
                  onLinkArmedChange={setLinkArmed}
                  onStartBlank={startBlankHtml}
                  onOpenTemplates={() => setTemplateOpen(true)}
                  onImportFile={() => htmlInputRef.current?.click()}
                  pendingType={pendingType}
                  toolPalette={<ToolPalette tool={activeTool} onTool={chooseTool} />}
                  pendingHtml={pendingHtml}
                  pendingAtEnd={pendingAtEnd}
                  onPlaced={() => { setPendingType(null); setPendingHtml(null); setPendingAtEnd(false) }}
                  onCancelPlacement={() => { setPendingType(null); setPendingHtml(null); setPendingAtEnd(false) }}
                  brushColor={brushColor}
                  brushTarget={brushTarget}
                  brushRecentColors={recentBrushColors}
                  onBrushColor={chooseBrushColor}
                  onBrushTarget={setBrushTarget}
                  onBrushUse={rememberBrushColor}
                />
              </ChunkErrorBoundary>
              {/* Right rail in HTML mode: element properties when something
                  is selected in the edit iframe, site settings otherwise. */}
              {!aiWorkspaceOpen && <RailSlot
                side="right"
                label={t('Properties')}
                open={rightOpen}
                narrow={isNarrow}
                onOpen={() => setRail('right', true)}
                onClose={() => setRail('right', false)}
              >
                <div data-tour="properties" className="studio-panel flex w-72 min-w-0 max-w-full shrink-0 flex-col overflow-hidden border-l">
                  <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-3 py-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[var(--studio-text-muted)]">
                      {t('Properties')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRail('right', false)}
                      title={t('Hide panel')}
                      aria-label={t('Hide panel')}
                      className="studio-icon-btn h-7 w-7 text-xs"
                    >
                      »
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {htmlSelection ? (
                      <ChunkErrorBoundary>
                        <HtmlElementPanel
                          info={htmlSelection}
                          viewport={isMobileDevice(htmlDevice) ? 'mobile' : 'pc'}
                          pages={storePages}
                          onChange={(patch) => workspaceRef.current?.updateSelectedElement?.(patch)}
                          onSelectParent={() => workspaceRef.current?.selectParent?.()}
                          onDuplicate={() => workspaceRef.current?.duplicateSelected?.()}
                          onMoveUp={() => workspaceRef.current?.moveSelected?.('up')}
                          onMoveDown={() => workspaceRef.current?.moveSelected?.('down')}
                          onDelete={() => workspaceRef.current?.deleteSelected?.()}
                          onResetMobile={() => workspaceRef.current?.resetSelectedMobileStyles?.()}
                          onMotionChange={(patch) => workspaceRef.current?.applyMotionToSelected?.(patch)}
                          onClose={() => workspaceRef.current?.clearSelection?.()}
                        />
                      </ChunkErrorBoundary>
                    ) : (
                      <PropertiesPanel
                        htmlMode
                        onApplyThemeToHtml={applyThemeToAllHtmlPages}
                        onReplaceHtmlColor={replaceHtmlColor}
                        htmlPageSettings={htmlPageSettings}
                        onHtmlPageSettings={changeHtmlPageSettings}
                        pageHtmlMap={pageHtmlMap}
                      />
                    )}
                  </div>
                </div>
              </RailSlot>}
              {/* Same handlers as the rail's panel: the spotlight is a bigger
                  window onto the element, not a second inspector. */}
              {!!spotlightElement && !!htmlSelection && (
                <ChunkErrorBoundary overlay onClose={() => setSpotlightElement(null)}>
                  <ElementSpotlight
                    open
                    element={spotlightElement}
                    info={htmlSelection}
                    viewport={isMobileDevice(htmlDevice) ? 'mobile' : 'pc'}
                    pages={storePages}
                    onChange={(patch, opts) => workspaceRef.current?.updateSelectedElement?.(patch, opts)}
                    onSelectParent={() => workspaceRef.current?.selectParent?.()}
                    onDuplicate={() => workspaceRef.current?.duplicateSelected?.()}
                    onMoveUp={() => workspaceRef.current?.moveSelected?.('up')}
                    onMoveDown={() => workspaceRef.current?.moveSelected?.('down')}
                    onDelete={() => workspaceRef.current?.deleteSelected?.()}
                    onResetMobile={() => workspaceRef.current?.resetSelectedMobileStyles?.()}
                    onClose={() => setSpotlightElement(null)}
                  />
                </ChunkErrorBoundary>
              )}
              {!!shareElement && (
                <ChunkErrorBoundary overlay onClose={() => setShareElement(null)}>
                  <ShareComponentDialog
                    open
                    element={shareElement}
                    sourceSiteId={id}
                    onClose={() => setShareElement(null)}
                  />
                </ChunkErrorBoundary>
              )}
            </>
          ) : (
            <>
              {!aiWorkspaceOpen && canvasMode !== 'source' && <RailSlot
                side="left"
                label={t('Files')}
                open={leftOpen}
                narrow={isNarrow}
                onOpen={() => setRail('left', true)}
                onClose={() => setRail('left', false)}
              >
                <Sidebar
                  key="components-rail"
                  onArmPlacement={(data, options) => {
                    if (options?.atEnd) {
                      switchCanvasMode('edit')
                      placeAtEnd(data)
                      return
                    }
                    if (options?.inView) {
                      switchCanvasMode('edit')
                      placeInView(data)
                      return
                    }
                    setPendingPlace(data)
                    switchCanvasMode('edit')
                    // On a phone the palette is a drawer covering the canvas —
                    // close it so the tap target is immediately visible.
                    if (isNarrow) setRail('left', false)
                  }}
                  onCollapse={() => setRail('left', false)}
                  filesPanel={
                    <PageFilesPanel
                      mode="pages"
                      htmlMap={pageHtmlMap}
                      onConvertToCanvas={convertHtmlToCanvas}
                      onBackToHtml={backToHtmlPage}
                      linkArmed={linkMode && !!linkSourceId}
                      onLinkToPage={(pid) => bindLinkSourceToPage(pid)}
                      onSelect={switchToPage}
                      onBeforePageChange={flushWorkspaceDrafts}
                      onActiveClick={() => switchCanvasMode((m) => (m === 'source' ? 'edit' : 'source'))}
                      liveStates={liveStates}
                      privatePages={privatePages}
                      onSendLive={sendFileLive}
                      onSetHidden={setFileHidden}
                    />
                  }
                />
              </RailSlot>}
              {/* Canvas column with the same View/Edit/Source bar the HTML
                  workspace has — identical chrome in both editor modes.
                  `relative` anchors the live code ticker to the canvas. */}
              <div className="relative flex min-w-0 flex-1 flex-col">
                <div className="studio-toolbar @container relative flex min-w-0 items-center gap-2 border-b px-3 py-1.5">
                  <div data-tour="canvas-modes" className="studio-segment shrink-0">
                    {[['view', 'View'], ['edit', 'Edit'], ['source', 'Source']].map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => switchCanvasMode(id)}
                        className={
                          canvasMode === id
                            ? 'studio-segment-btn studio-segment-btn-active'
                            : 'studio-segment-btn'
                        }
                      >
                      <SwitchLabel icon={MODE_ICONS[id]} collapse="mode">{t(label)}</SwitchLabel>
                      </button>
                    ))}
                  </div>
                  {canvasMode === 'edit' && <ToolPalette tool={activeTool} onTool={chooseTool} />}
                  {/* A page shown a part at a time: which part the canvas
                      shows (View opens on the first, as a visitor's does).
                      It gives way first where the bar is short of room: a
                      long part name pushed the ⋯ menu past the bar's end. It
                      may shrink as far as it must (min-w-0): a 64px floor still
                      ran the bar 7px past its end in Firefox at 1040px. */}
                  {canvasMode === 'edit' && currentParts.length > 0 && (
                    <select
                      value={shownPartOf(currentPage)}
                      onChange={(e) => showPart(currentPage.id, e.target.value)}
                      aria-label={t('Part of the page on the canvas')}
                      title={t('Part of the page on the canvas')}
                      className="studio-input min-w-0 max-w-[120px] shrink truncate px-2 py-1.5 text-xs font-medium @[1100px]:max-w-[200px]"
                    >
                      {currentParts.map((part, index) => (
                        <option key={part.key} value={part.key}>{part.label || t('Part {count}', { count: index + 1 })}</option>
                      ))}
                    </select>
                  )}
                  {/* Device controls — moved out of the app header so it stays
                      one row; they act on the canvas this bar belongs to. Same
                      order, widths and breakpoints as the HTML workspace's bar. */}
                  <span aria-hidden="true" className="studio-toolbar-sep" />
                  {/* Under 480px the device picker stands for both sides. */}
                  <div data-tour="devices" className="studio-segment hidden shrink-0 @[480px]:inline-flex">
                    <button
                      onClick={() => chooseViewport('pc')}
                      className={
                        viewport === 'pc'
                          ? 'studio-segment-btn studio-segment-btn-active'
                          : 'studio-segment-btn'
                      }
                    >
                      <SwitchLabel icon={DEVICE_ICONS.pc} collapse="device">{t('PC')}</SwitchLabel>
                    </button>
                    <button
                      onClick={() => chooseViewport('mobile')}
                      className={
                        viewport === 'mobile'
                          ? 'studio-segment-btn studio-segment-btn-active'
                          : 'studio-segment-btn'
                      }
                    >
                      <SwitchLabel icon={DEVICE_ICONS.mobile} collapse="device">{t('Mobile')}</SwitchLabel>
                    </button>
                  </div>
                  <DevicePicker
                    items={CANVAS_SIZE_ITEMS}
                    value={curPreset ? `${viewport}:${curPreset.id}` : null}
                    onPick={pickCanvasSize}
                    laptopFrame={laptopFrameEnabled}
                    onLaptopFrameToggle={canvasMode !== 'source' ? toggleLaptopFrame : undefined}
                    fallbackLabel={`${t('Custom')} · ${curFold ? `${curW}×${curFold}` : `${curW}px`}`}
                    collapse
                  />
                  {canvasMode !== 'source' && (
                    <button
                      type="button"
                      onClick={toggleBrowserFrame}
                      aria-pressed={browserFrameEnabled}
                      title={t(browserFrameEnabled ? 'Hide browser frame' : 'Show browser frame')}
                      className={`studio-btn hidden shrink-0 items-center gap-1.5 px-2.5 py-1.5 text-xs @[760px]:inline-flex ${
                        browserFrameEnabled
                          ? 'border-[var(--studio-accent)] bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]'
                          : 'studio-btn-secondary'
                      }`}
                    >
                      <MonitorIcon size={14} />
                      <span className="hidden @[1000px]:inline">{t('Browser')}</span>
                    </button>
                  )}
                  {canvasMode === 'edit' && (
                    <div className="hidden @[760px]:block">{canvasZoomControl}</div>
                  )}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setCanvasToolsOpen((open) => !open)}
                      aria-expanded={canvasToolsOpen}
                      data-tour="canvas-tools"
                      title={t('Canvas tools')}
                      aria-label={t('Canvas tools')}
                      className={`studio-icon-btn ${canvasToolsOpen ? 'bg-[var(--studio-control-hover)] text-[var(--studio-text)]' : ''}`}
                    >
                      <MoreHorizontalIcon size={17} />
                    </button>
                    {canvasToolsOpen && (
                      <>
                        <div className="fixed inset-0 z-30" onClick={() => setCanvasToolsOpen(false)} />
                        <div className="studio-menu absolute right-0 top-[calc(100%+6px)] z-40 w-72 p-2">
                          {/* A bar under 760px has no room for how the page
                              is looked at: the zoom, full screen and browser
                              frame leave it and come back here, on top. */}
                          {canvasMode !== 'source' && (
                            <div className="mb-2 space-y-1 border-b border-[var(--studio-border)] pb-2 @[760px]:hidden">
                              {canvasMode === 'edit' && (
                                <div className="flex items-center justify-between gap-2 px-1">
                                  <span className="text-xs text-[var(--studio-text-muted)]">{t('Zoom')}</span>
                                  {canvasZoomControl}
                                </div>
                              )}
                              <button
                                type="button"
                                aria-pressed={browserFrameEnabled}
                                onClick={toggleBrowserFrame}
                                className={`studio-menu-item ${browserFrameEnabled ? 'bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]' : ''}`}
                              >
                                <MonitorIcon size={14} />
                                {t(browserFrameEnabled ? 'Hide browser frame' : 'Show browser frame')}
                              </button>
                            </div>
                          )}
                          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-text-faint)]">{t('Custom resolution')}</div>
                          <div className="mb-2 flex items-center gap-1.5">
                            <input ref={resolutionWidthRef} key={`tool-width-${viewport}-${curW}`} type="number" min={viewport === 'mobile' ? 240 : 320} max={viewport === 'mobile' ? 1200 : 4000} defaultValue={curW} aria-label={t('Custom width (px)')} className="studio-input min-w-0 flex-1 px-2 py-1.5 text-xs" />
                            <span className="text-xs text-[var(--studio-text-faint)]">×</span>
                            <input ref={resolutionHeightRef} key={`tool-height-${viewport}-${curFold}`} type="number" min="0" max="20000" defaultValue={curFold || ''} placeholder="—" aria-label={t('Custom height (px)')} className="studio-input min-w-0 flex-1 px-2 py-1.5 text-xs" />
                            <button type="button" onClick={applyCustomCanvasResolution} className="studio-btn studio-btn-secondary px-2">{t('Apply')}</button>
                          </div>
                          {canvasMode !== 'source' && viewport === 'mobile' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPageSettings(activePageId, { showScrollIndicator: !showMobileScrollIndicator })
                                setCanvasToolsOpen(false)
                              }}
                              className={`studio-menu-item mb-1 ${showMobileScrollIndicator ? 'bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]' : ''}`}
                            >
                              <EyeIcon size={14} />
                              {t(showMobileScrollIndicator ? 'Hide scroll indicator' : 'Show scroll indicator')}
                            </button>
                          )}
                          {canvasMode === 'edit' && (
                            <div className="space-y-1">
                              <button type="button" onClick={() => setGridStep(gridStep ? 0 : 10)} className={`studio-menu-item ${gridStep ? 'bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]' : ''}`}><NodeIcon name="grid" size={14} />{t('Grid')}</button>
                              <button type="button" onClick={() => { setBrushMode(false); setLinkMode(!linkMode); setCanvasToolsOpen(false) }} className={`studio-menu-item ${linkMode ? 'bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]' : ''}`}><LinkIcon size={13} /> {t('Link')}</button>
                              <button type="button" onClick={() => { const next = !brushMode; setBrushMode(next); if (next) setLinkMode(false); setCanvasToolsOpen(false) }} className={`studio-menu-item ${brushMode ? 'bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]' : ''}`}><PaletteIcon size={13} /> {t('Brush')}</button>
                            </div>
                          )}
                          {canvasMode !== 'source' && (
                            <div className="mt-2 border-t border-[var(--studio-border)] pt-2">{liveCodeControls}</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  <span className="ml-auto hidden min-w-0 flex-1 truncate pl-1 text-xs text-[var(--studio-text-muted)] @[1180px]:block">
                    {canvasMode === 'view'
                      ? t('Read-only preview of this page')
                      : canvasMode === 'source'
                        ? t('Page schema & custom code')
                        : brushMode
                          ? t('Brush tool: choose target + color, then click items')
                          : linkMode
                          ? t('Link tool: pick a link, then its target')
                          : t('Drag, resize, and edit components')}
                  </span>
                </div>
                {canvasMode === 'edit' && brushMode && (
                  <ChunkErrorBoundary overlay onClose={() => setBrushMode(false)}>
                    <BrushControls
                      brushColor={brushColor}
                      brushTarget={brushTarget}
                      recentColors={recentBrushColors}
                      onColor={chooseBrushColor}
                      onTarget={setBrushTarget}
                    />
                  </ChunkErrorBoundary>
                )}
                {/* Tap-to-place guidance banner (component mode). */}
                {canvasMode === 'edit' && pendingPlace && (
                  <div className="flex items-center gap-2 border-b border-[#c7d2fe] bg-[#eef2ff] px-4 py-1.5 text-xs text-[#3730a3]">
                    <span className="min-w-0 truncate">
                      {t('Placing “{name}” — tap or click a spot on the canvas.', { name: t(pendingPlace.label || 'component') })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingPlace(null)}
                      className="ml-auto shrink-0 rounded-lg border border-[#a5b4fc] bg-white px-2 py-0.5 font-medium text-[#3730a3] hover:bg-[#e0e7ff]"
                    >
                      {t('Cancel')}
                    </button>
                  </div>
                )}
                {/* Link-tool guidance banner (component mode). */}
                {canvasMode === 'edit' && linkMode && (
                  <div className="flex items-center gap-2 border-b border-[#bfdbfe] bg-[#eff6ff] px-4 py-1.5 text-xs text-[#1e40af]">
                    <LinkIcon size={13} aria-hidden />
                    <span>
                      {linkSourceId
                        ? t('Now click the target component — or click a PAGE in the left Files panel to link to another page.')
                        : t('Click a button or link component to start, then click where it should jump to.')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLinkMode(false)}
                      className="ml-auto rounded-lg border border-[#93c5fd] bg-white px-2 py-0.5 font-medium text-[#1e40af] hover:bg-[#dbeafe]"
                    >
                      {t('Done')}
                    </button>
                  </div>
                )}
                {/* Full screen shows the page as visitors get it, in the chosen
                    PC or phone size: the preview, not the editing canvas. */}
                <FullscreenStage ref={canvasStageRef} active={fullscreen} onExit={() => toggleFullscreen()}>
                {canvasMode === 'edit' && !fullscreen ? (
                  <Canvas
                    zoom={canvasZoom}
                    onFitScale={setCanvasFitScale}
                    brushMode={brushMode}
                    brushColor={brushColor}
                    brushTarget={brushTarget}
                    onBrushUse={rememberBrushColor}
                    pendingPlace={pendingPlace}
                    onPlaceAt={placePendingAt}
                    browserFrame={browserFrameEnabled}
                    laptopFrame={laptopFrameEnabled}
                    browserSiteTitle={title}
                    browserFavicon={siteOptions?.seo?.favicon || siteOptions?.favicon || ''}
                    browserAddress={currentPage.canonicalUrl || customDomain || `${slug || 'preview'}.sitebuilder.local`}
                    browserPages={storePages}
                    browserCurrentPageId={currentPageId}
                    onBrowserPageSelect={switchToPage}
                    onBrowserPageEdit={editBrowserPage}
                    onBrowserFaviconEdit={editBrowserFavicon}
                    onBrowserAddressChange={changeBrowserAddress}
                    onSpotlight={(id) => setSpotlightComponentId((current) => toggleSpotlightTarget(current, id))}
                  />
                ) : canvasMode === 'view' || fullscreen ? (
                  <ChunkErrorBoundary fallback={<PanelFallback />}>
                    <CanvasPreview
                      // viewNonce is part of the key so every switch into View
                      // rebuilds the preview from scratch — that is what replays
                      // the scroll-reveal animations, which only run once per
                      // document.
                      key={`${currentPage.id}-${viewport}-${componentViewNeedsIframe ? 'iframe' : 'renderer'}-${viewNonce}`}
                      page={currentPage}
                      viewport={viewport}
                      width={curW}
                      fold={curFold}
                      background={
                        viewport === 'mobile'
                          ? currentPage.backgroundMobile || currentPage.background || '#ffffff'
                          : currentPage.background || '#ffffff'
                      }
                      iframeHtml={componentViewHtml}
                      colorMode={componentColorMode}
                      title={`${currentPage.name || 'Page'} preview`}
                      browserFrame={browserFrameEnabled}
                      laptopFrame={laptopFrameEnabled}
                      browserSiteTitle={title}
                      browserFavicon={siteOptions?.seo?.favicon || siteOptions?.favicon || ''}
                      browserAddress={currentPage.canonicalUrl || customDomain || `${slug || 'preview'}.sitebuilder.local`}
                      browserPages={storePages}
                      browserCurrentPageId={currentPageId}
                      onBrowserPageSelect={switchToPage}
                      onBrowserPageEdit={editBrowserPage}
                      onBrowserFaviconEdit={editBrowserFavicon}
                      onBrowserAddressChange={changeBrowserAddress}
                    />
                  </ChunkErrorBoundary>
                ) : (
                  <div className="studio-panel min-h-0 flex-1">
                    <ChunkErrorBoundary fallback={<PanelFallback />}>
                      <CodePanel
                        ref={codePanelRef}
                        htmlDrafts={componentSourceDrafts}
                        onHtmlDraftsChange={setComponentSourceDrafts}
                        currentPageId={currentPageId}
                        htmlMap={pageHtmlMap}
                        onApplyHtml={applyComponentSourceHtml}
                      />
                    </ChunkErrorBoundary>
                  </div>
                )}
                </FullscreenStage>
                {/* Same overlay as HTML mode, drawing a component instead of a
                    DOM element — the properties panel inside it is the rail's
                    own, so an edit here is an edit there. */}
                {!!spotlightComponentId && (
                  <ChunkErrorBoundary overlay onClose={() => setSpotlightComponentId(null)}>
                    <ComponentSpotlight
                      open
                      componentId={spotlightComponentId}
                      onClose={() => setSpotlightComponentId(null)}
                    />
                  </ChunkErrorBoundary>
                )}
                {/* What that last edit did to the page's code, typed out over
                    the canvas. Off in Source mode, where the file is already
                    on screen. */}
                {liveCodeEnabled && canvasMode !== 'source' && !spotlightComponentId && (
                  <ChunkErrorBoundary quiet>
                    <CodeActivityOverlay
                      pageId={currentPageId}
                      title={title}
                      holdMs={liveCodeHold}
                      onOpenSource={openLiveCodeSource}
                    />
                  </ChunkErrorBoundary>
                )}
              </div>
              {!aiWorkspaceOpen && canvasMode !== 'source' && <RailSlot
                side="right"
                label={t('Properties')}
                open={rightOpen}
                narrow={isNarrow}
                onOpen={() => setRail('right', true)}
                onClose={() => setRail('right', false)}
              >
              <div data-tour="properties" className="studio-panel flex w-72 min-w-0 max-w-full shrink-0 flex-col overflow-hidden border-l">
                <div className="flex shrink-0 items-center justify-between border-b border-[var(--studio-border)] px-3 py-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--studio-text-muted)]">
                    {t('Properties')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRail('right', false)}
                    title={t('Hide panel')}
                    aria-label={t('Hide panel')}
                    className="rounded-md px-1.5 py-0.5 text-xs text-[var(--studio-text-faint)] hover:bg-[var(--studio-control-hover)] hover:text-[var(--studio-text)]"
                  >
                    »
                  </button>
                </div>
                <div className="min-h-0 flex-1"><PropertiesPanel /></div>
              </div>
              </RailSlot>}
            </>
          )}

          {aiWorkspaceOpen && (
            <ChunkErrorBoundary overlay onClose={() => setAiOpen(false)}>
              <AiChatPanel
                open
                presentation="workspace"
                onPresentationChange={setAiPanelLayout}
                onClose={() => setAiOpen(false)}
                currentHtml={siteHtml}
                onApplyHtml={applyAiDocument}
              />
            </ChunkErrorBoundary>
          )}

          {dragOver && (
            <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-[#4f46e5]/10">
              <div className="rounded-lg border-2 border-dashed border-[#4f46e5] bg-white/95 px-6 py-4 text-center text-sm font-medium text-[#4f46e5] shadow-lg">
                {t('Drop an HTML file or project .json (HTML is imported as a file)')}
              </div>
            </div>
          )}
        </div>

        <DragOverlay>
          {activeType ? (
            <div className="flex items-center gap-2 rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm shadow-lg">
              <span>{registry[activeType].icon}</span>
              <span className="font-medium text-gray-700">
                {t(registry[activeType].label)}
              </span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {aiOn && aiOpen && effectiveAiPanelLayout === 'compact' && (
        <ChunkErrorBoundary overlay onClose={() => setAiOpen(false)}>
          <AiChatPanel
            open
            presentation="compact"
            onPresentationChange={setAiPanelLayout}
            onClose={() => setAiOpen(false)}
            currentHtml={siteHtml}
            onApplyHtml={applyAiDocument}
          />
        </ChunkErrorBoundary>
      )}

      {templateOpen && (
        <ChunkErrorBoundary overlay onClose={() => setTemplateOpen(false)}>
          <TemplatePicker
            open={templateOpen}
            title={title}
            theme={theme}
            onPick={pickTemplate}
            onClose={() => setTemplateOpen(false)}
          />
        </ChunkErrorBoundary>
      )}

      {controlCenterOpen && (
        <ChunkErrorBoundary overlay onClose={() => { setControlCenterOpen(false); setControlCenterFocus(''); setControlCenterTab('readiness') }}>
          <SiteControlCenter
            open={controlCenterOpen}
            focusField={controlCenterFocus}
            initialTab={controlCenterTab}
            onClose={() => { setControlCenterOpen(false); setControlCenterFocus(''); setControlCenterTab('readiness') }}
            site={{
              id,
              title,
              slug,
              published,
              site_options: siteOptions,
              review_token: reviewToken,
              custom_domain: customDomain,
              domain_status: domainStatus,
            }}
            schema={editorSchema}
            pageHtmlMap={pageHtmlMap}
            onSitePatch={applySitePatch}
            onHtmlContentChange={importHtmlIntoPage}
            onSchemaContentChange={applyManagedSchema}
          />
        </ChunkErrorBoundary>
      )}

      {aiOn && wizardOpen && (
        <ChunkErrorBoundary overlay onClose={() => setWizardOpen(false)}>
          <AiWizard
            open={wizardOpen}
            initialBrand={title === 'Untitled site' ? '' : title}
            onClose={() => setWizardOpen(false)}
            onApply={applyWizardSite}
            onOpenTemplates={() => setTemplateOpen(true)}
          />
        </ChunkErrorBoundary>
      )}

      {notesOpen && (
        <ChunkErrorBoundary overlay onClose={() => setNotesOpen(false)}>
          <NotesPanel open={notesOpen} onClose={() => setNotesOpen(false)} />
        </ChunkErrorBoundary>
      )}

      {shortcutsOpen && (
        <ChunkErrorBoundary overlay onClose={() => setShortcutsOpen(false)}>
          <ShortcutsHelp onClose={() => setShortcutsOpen(false)} />
        </ChunkErrorBoundary>
      )}
      {tourOpen && (
        <ChunkErrorBoundary overlay onClose={() => setTourOpen(false)}>
          <EditorTour open={tourOpen} onClose={() => setTourOpen(false)} />
        </ChunkErrorBoundary>
      )}

      {historyOpen && (
        <ChunkErrorBoundary overlay onClose={() => setHistoryOpen(false)}>
          <HistoryPanel
            open={historyOpen}
            siteId={id}
            onClose={() => setHistoryOpen(false)}
            onSave={(options) => save(undefined, options)}
            hasUnsavedChanges={dirty || htmlDirty || metaDirty || workspaceDirty}
            autoSaveEnabled={autoSaveEnabled}
            onAutoSaveEnabled={setAutoSaveEnabled}
            onRestore={restoreHistoryVersion}
            pageId={currentPageId}
            pageName={currentPage?.name || ''}
            onSendLive={published ? sendHistoryVersionLive : undefined}
            liveAt={liveAt}
          />
        </ChunkErrorBoundary>
      )}
    </div>
  )
}
