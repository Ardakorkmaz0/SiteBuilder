import { useEffect, useRef, useState } from 'react'
import { createSite } from '../../api/sites.js'
import { markAiWizardOffered } from '../../utils/aiWizardOffer.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import { TEMPLATE_LAYOUTS, TEMPLATE_LIBRARY, TEMPLATE_LIBRARY_GROUPS, TEMPLATE_SITE_CATEGORY_MAP } from '../../utils/templateLibrary.js'
import { localizeTemplateHtml } from '../../utils/templateLocalization.js'
import { DEFAULT_THEME } from '../../utils/theme.js'
import { apiError } from '../../utils/errors.js'
import { readFileText } from '../../utils/fileText.js'
import StudioIcon from './StudioIcon.jsx'
import { CheckIcon, FileCodeIcon, LayersIcon, PaletteIcon } from '../icons.jsx'
import { useDialogMotion } from '../../ui/useDialogMotion.js'
import { useIsGuest } from '../../store/authStore.js'

const LEGACY_CATEGORY_MAP = {
  other: 'other',
  // Keep the former wizard identifiers valid for any persisted draft.
  resume: 'personal', restaurant: 'business', photography: 'portfolio', bio: 'personal',
}

// Catch-all type for sites that fit none of the template categories — it has
// no template variants, so the start choices there are blank canvas / import.
const OTHER_CATEGORY = {
  id: 'other',
  icon: '✨',
  name: 'Other / custom',
  desc: 'Anything else: start from a blank canvas or bring your own HTML.',
  variants: [],
}

const LAYOUT_NAMES = Object.fromEntries(TEMPLATE_LAYOUTS.map((layout) => [layout.id, layout.name]))
const RECOMMENDED_TEMPLATES = 4

// Every type also offers these alternative starting points besides the
// recommended templates: an empty drag-and-drop canvas, or the user's own
// HTML (an uploaded file, pasted code, or an empty HTML page to fill in the
// editor).
const START_MODES = [
  { id: 'template', icon: PaletteIcon, name: 'Ready template', desc: 'Pick a designed starting point and edit it.' },
  { id: 'blank', icon: LayersIcon, name: 'Blank canvas', desc: 'Start empty and drag components onto the canvas yourself.' },
  { id: 'import', icon: FileCodeIcon, name: 'Your own HTML', desc: 'Upload an .html file, paste code, or start with an empty HTML page.' },
]

function MiniPreview({ html, title }) {
  const boxRef = useRef(null)
  const [scale, setScale] = useState(0.24)

  useEffect(() => {
    const element = boxRef.current
    if (!element) return undefined
    const update = () => {
      if (element.clientWidth > 0) setScale(element.clientWidth / 1067)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={boxRef} className="aspect-[2/1] overflow-hidden sm:aspect-[4/3] rounded-[var(--studio-radius-sm)] bg-[var(--studio-panel-raised)]" data-theme-inverted>
      <iframe
        title={title}
        srcDoc={html}
        sandbox=""
        tabIndex={-1}
        className="pointer-events-none border-0"
        style={{ width: 1067, height: 800, transform: `scale(${scale})`, transformOrigin: 'top left' }}
      />
    </div>
  )
}

export default function CreateSiteWizard({ open, origin, onClose, onCreated }) {
  const { language, t } = useLanguage()
  const [step, setStep] = useState(0)
  const [stepDirection, setStepDirection] = useState('forward')
  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState('portfolio')
  // The site's copy starts in the language the person is using the app in,
  // as the editor's template picker does; it was fixed to Turkish, so an
  // English user's new site came out with Turkish text and a Turkish page.
  const [contentLanguage, setContentLanguage] = useState(language === 'tr' ? 'tr' : 'en')
  const [templateId, setTemplateId] = useState('')
  const [showAllTemplates, setShowAllTemplates] = useState(false)
  const [startMode, setStartMode] = useState('template') // template | blank | import
  const [importHtml, setImportHtml] = useState('')
  const [importName, setImportName] = useState('')
  const [publishNow, setPublishNow] = useState(false)
  // A guest cannot publish: ticked, the box made the server refuse to create
  // the site at all. The editor's Publish button explains the account part.
  const isGuest = useIsGuest()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)
  const { dialogRef, backdropRef, requestClose, onKeyDown } = useDialogMotion({
    open,
    origin,
    disabled: creating,
    onClose: () => {
      setStep(0)
      setStepDirection('forward')
      setError('')
      onClose?.()
    },
  })

  const category =
    categoryId === 'other'
      ? OTHER_CATEGORY
      : TEMPLATE_LIBRARY.find((item) => item.id === categoryId) || TEMPLATE_LIBRARY[0]
  // The first few are the recommendation; the rest of the category is one
  // click away instead of hidden until the editor's gallery.
  const recommended = showAllTemplates ? category.variants : category.variants.slice(0, RECOMMENDED_TEMPLATES)
  const selectedTemplate = category.variants.find((item) => item.id === templateId) || recommended[0]
  const previewTitle = title.trim() || t('My Site')
  // The "Other" type has no templates — its start choices are blank / import.
  const availableModes = category.variants.length
    ? START_MODES
    : START_MODES.filter((mode) => mode.id !== 'template')
  const effectiveMode = availableModes.some((mode) => mode.id === startMode)
    ? startMode
    : availableModes[0].id
  const localizedPreview =
    effectiveMode === 'template' && selectedTemplate
      ? localizeTemplateHtml(selectedTemplate.build(previewTitle), contentLanguage)
      : ''
  // "Your own HTML" needs no file in hand: like a blank canvas, an HTML page
  // can open empty, and the editor offers upload, paste and write there.
  const canLeaveStartStep =
    effectiveMode === 'blank' ||
    effectiveMode === 'import' ||
    (effectiveMode === 'template' && !!selectedTemplate)
  const emptyImport = effectiveMode === 'import' && !importHtml.trim()

  if (!open) return null

  function close() {
    requestClose()
  }

  function changeStep(next) {
    setStepDirection(next > step ? 'forward' : 'backward')
    setStep(next)
  }

  function loadHtmlFile(file) {
    if (!file) return
    readFileText(file).then((text) => {
      setImportHtml(text)
      setImportName(file.name)
    }).catch(() => setError(t('Could not read that file. Try pasting the code instead.')))
  }

  async function create() {
    const safeTitle = title.trim()
    if (!safeTitle || creating || !canLeaveStartStep) return
    setCreating(true)
    setError('')
    try {
      // Blank canvas → an empty drag-and-drop page; template / import carry a
      // full HTML document and open straight in the HTML workspace.
      const html =
        effectiveMode === 'template'
          ? localizeTemplateHtml(selectedTemplate.build(safeTitle), contentLanguage)
          : effectiveMode === 'import'
            ? importHtml.trim()
            : ''
      const schema = {
        theme: { ...DEFAULT_THEME },
        customCss: '',
        customJs: '',
        contentLanguage,
        pages: [{
          id: 'page_home',
          name: contentLanguage === 'tr' ? 'Ana Sayfa' : 'Home',
          // The page carries the language itself: `contentLanguage` above is not
          // part of the saved schema, so a Turkish site opened with its page
          // language (lang attribute, SEO tags) still set to English.
          language: contentLanguage,
          // An HTML page with no code yet is still an HTML page: the editor
          // opens its HTML workspace, not the component canvas.
          mode: html || effectiveMode === 'import' ? 'html' : 'empty',
          html,
          components: [],
        }],
      }
      const site = await createSite(safeTitle, {
        html,
        schema,
        category: TEMPLATE_SITE_CATEGORY_MAP[category.id] || LEGACY_CATEGORY_MAP[category.id] || 'other',
        published: publishNow && !isGuest,
      })
      // Starting empty is choosing to build the page by hand, on a canvas or
      // in HTML: the editor does not open the AI site wizard over that choice.
      if (effectiveMode === 'blank' || emptyImport) markAiWizardOffered(site.id)
      onCreated?.(site)
    } catch (e) {
      setError(apiError(e))
      setCreating(false)
    }
  }

  const startLabel =
    effectiveMode === 'template'
      ? t(selectedTemplate?.name || 'Ready template')
      : effectiveMode === 'blank'
        ? t('Blank canvas')
        : emptyImport ? t('Empty HTML page') : importName || t('Pasted code')
  const stepLabels = [t('Site title'), t('Starting point'), t('Ready to create')]

  return (
    <div ref={backdropRef} className="studio-theme-surface studio-overlay studio-create-overlay fixed inset-0 z-[150] flex items-end justify-center sm:items-center sm:p-4" onClick={close} onKeyDown={onKeyDown}>
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-site-title"
        className="studio-create-dialog flex w-full max-w-4xl flex-col overflow-hidden bg-[var(--studio-panel-raised)] text-[var(--studio-text)]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="px-[19px] pt-5 sm:px-6 sm:pt-6">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 id="create-site-title" className="studio-create-title">{t('Create a new site')}</h2>
              <p className="mt-1 text-[0.8125rem] text-[var(--studio-text-muted)]">{t('Step {current} of 3', { current: step + 1 })} · {stepLabels[step]}</p>
            </div>
            <button type="button" aria-label={t('Close')} onClick={close} title={t('Close')} className="studio-create-close"><StudioIcon name="x" /></button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1.5" aria-hidden="true">
            {stepLabels.map((label, index) => (
              <div key={label} className="min-w-0">
                <span className="studio-create-progress"><span data-complete={index <= step} /></span>
                <span className={`mt-1.5 hidden truncate text-xs font-medium sm:block ${index === step ? 'text-[var(--studio-text)]' : 'text-[var(--studio-text-faint)]'}`}>{label}</span>
              </div>
            ))}
          </div>
        </header>

        <div key={step} data-direction={stepDirection} className="studio-create-step min-h-0 flex-1 overflow-y-auto px-[19px] py-5 sm:px-6">
          {step === 0 && (
            <div className="space-y-5">
              <label className="block">
                <span className="mb-1.5 block text-[0.8125rem] font-medium text-[var(--studio-text)]">{t('Site title')}</span>
                <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('e.g. My Portfolio')} className="studio-input min-h-11 w-full px-3.5 text-sm" />
              </label>
              <fieldset>
                <legend className="mb-2 text-[0.8125rem] font-medium text-[var(--studio-text)]">{t('What kind of site is this?')}</legend>
                <div className="space-y-4">
                  {[...TEMPLATE_LIBRARY_GROUPS, { id: 'other', name: '', categories: [OTHER_CATEGORY] }].map((group) => (
                    <div key={group.id} role="group" aria-label={group.name ? t(group.name) : t(OTHER_CATEGORY.name)}>
                      {group.name && <p className="mb-1.5 text-xs text-[var(--studio-text-muted)]">{t(group.name)}</p>}
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {group.categories.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setCategoryId(item.id)
                              setTemplateId(item.variants[0]?.id || '')
                              setShowAllTemplates(false)
                              if (!item.variants.length && startMode === 'template') setStartMode('blank')
                            }}
                            aria-pressed={categoryId === item.id}
                            className={`studio-create-choice relative flex min-h-20 items-center gap-3 rounded-[var(--studio-radius-lg)] border p-3 text-left transition ${categoryId === item.id ? 'border-[var(--studio-accent)] bg-[var(--studio-accent-soft)]' : 'border-[var(--studio-border)] hover:border-[var(--studio-border-strong)] hover:bg-[var(--studio-panel-muted)]'}`}
                          >
                            <span className="min-w-0 pr-5"><strong className="block text-[0.8125rem] font-medium text-[var(--studio-text)]">{t(item.name)}</strong><span className="mt-0.5 line-clamp-2 text-xs leading-4 text-[var(--studio-text-muted)]">{t(item.desc)}</span></span>
                            {categoryId === item.id && <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--studio-accent)] text-[var(--studio-on-accent)]"><CheckIcon size={12} /></span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <fieldset>
                <legend className="mb-2 text-[0.8125rem] font-medium text-[var(--studio-text)]">{t('How do you want to start?')}</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {availableModes.map((mode) => {
                    const ModeIcon = mode.icon
                    const selected = effectiveMode === mode.id
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setStartMode(mode.id)}
                        aria-pressed={selected}
                        className={`studio-create-choice relative flex min-h-28 flex-col gap-3 rounded-[var(--studio-radius-lg)] border p-3.5 text-left transition ${selected ? 'border-[var(--studio-accent)] bg-[var(--studio-accent-soft)]' : 'border-[var(--studio-border)] hover:border-[var(--studio-border-strong)] hover:bg-[var(--studio-panel-muted)]'}`}
                      >
                        <span className={`grid h-9 w-9 place-items-center rounded-[var(--studio-radius-lg)] ${selected ? 'bg-[var(--studio-accent)] text-[var(--studio-on-accent)]' : 'bg-[var(--studio-control)] text-[var(--studio-text-muted)]'}`} aria-hidden><ModeIcon size={17} /></span>
                        <span className="min-w-0"><strong className="block text-[0.8125rem] font-medium text-[var(--studio-text)]">{t(mode.name)}</strong><span className="mt-1 block text-xs leading-4 text-[var(--studio-text-muted)]">{t(mode.desc)}</span></span>
                      </button>
                    )
                  })}
                </div>
              </fieldset>

              {effectiveMode === 'template' && (
                <>
                  <fieldset>
                    <legend className="mb-2 text-[0.8125rem] font-medium text-[var(--studio-text)]">{t('Content language')}</legend>
                    <div className="flex gap-2">
                      {[['tr', 'Türkçe'], ['en', 'English']].map(([value, label]) => (
                        <button key={value} type="button" onClick={() => setContentLanguage(value)} aria-pressed={contentLanguage === value} className={`rounded-[var(--studio-radius-sm)] border px-4 py-2 text-[0.8125rem] font-medium ${contentLanguage === value ? 'border-[var(--studio-accent)] bg-[var(--studio-accent-soft)] text-[var(--studio-accent-hover)]' : 'border-[var(--studio-border-strong)] text-[var(--studio-text)]'}`}>{label}</button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend className="mb-2 text-[0.8125rem] font-medium text-[var(--studio-text)]">{t('Choose a template')}</legend>
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                      {recommended.map((item) => {
                        const selected = item.id === selectedTemplate.id
                        const sample = localizeTemplateHtml(item.build(previewTitle), contentLanguage)
                        return (
                          <button key={item.id} type="button" onClick={() => setTemplateId(item.id)} aria-pressed={selected} className={`studio-create-choice overflow-hidden rounded-[var(--studio-radius-lg)] border p-1.5 text-left transition ${selected ? 'border-[var(--studio-accent)]' : 'border-[var(--studio-border)] hover:border-[var(--studio-border-strong)]'}`}>
                            <MiniPreview html={sample} title={t('{name} preview', { name: t(item.name) })} />
                            <span className="flex items-center justify-between gap-2 px-1.5 py-2 text-[0.8125rem] font-medium text-[var(--studio-text)]">
                              <span className="min-w-0">{t(item.name)}{item.layout && <span className="ml-2 text-[11px] font-medium text-[var(--studio-text-faint)]">{t(LAYOUT_NAMES[item.layout])}</span>}</span>
                              {selected && <CheckIcon size={14} className="shrink-0 text-[var(--studio-accent-hover)]" />}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    {!showAllTemplates && category.variants.length > RECOMMENDED_TEMPLATES && (
                      <button type="button" onClick={() => setShowAllTemplates(true)} className="studio-btn studio-btn-secondary mt-3 min-h-9 px-3 text-xs">
                        {t('Show all {count}', { count: category.variants.length })}
                      </button>
                    )}
                  </fieldset>
                </>
              )}

              {effectiveMode === 'blank' && (
                <div className="rounded-[var(--studio-radius-lg)] border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-panel-muted)] p-5 text-sm leading-6 text-[var(--studio-text-muted)]">
                  {t('You start with an empty canvas and drag components onto it yourself; nothing is pre-made.')}
                </div>
              )}

              {effectiveMode === 'import' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".html,.htm"
                      className="hidden"
                      onChange={(event) => {
                        loadHtmlFile(event.target.files?.[0])
                        event.target.value = ''
                      }}
                    />
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="studio-btn studio-btn-secondary min-h-10 px-4">
                      <FileCodeIcon size={15} /> {t('Upload HTML file…')}
                    </button>
                    {importName && (
                      <span className="rounded-full bg-[var(--studio-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--studio-accent-hover)]">
                        {t('Loaded file: {name}', { name: importName })}
                      </span>
                    )}
                    <span className="text-xs text-[var(--studio-text-faint)]">{t('or paste your code below')}</span>
                  </div>
                  <textarea
                    value={importHtml}
                    onChange={(event) => { setImportHtml(event.target.value); setImportName('') }}
                    spellCheck={false}
                    rows={10}
                    placeholder={t('Paste your HTML code here…')}
                    className="studio-input w-full resize-y px-3 py-2.5 font-mono text-xs leading-relaxed"
                  />
                  {importHtml.trim() ? (
                    <div className="overflow-hidden rounded-[var(--studio-radius-lg)] border border-[var(--studio-border)]">
                      <iframe title={t('Imported HTML preview')} srcDoc={importHtml} sandbox="" className="h-[240px] w-full border-0 bg-[var(--studio-panel-raised)]" />
                    </div>
                  ) : (
                    <p className="rounded-[var(--studio-radius-lg)] border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-panel-muted)] p-4 text-sm leading-6 text-[var(--studio-text-muted)]">
                      {t('No file yet? Continue without one: the editor opens an empty HTML page where you can upload, paste or write your code.')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-5 md:grid-cols-[1fr_1.2fr]">
              <div className="space-y-3">
                <h3 className="text-base font-medium text-[var(--studio-text)]">{t('Ready to create')}</h3>
                <dl className="divide-y divide-[var(--studio-border)] rounded-[var(--studio-radius-lg)] border border-[var(--studio-border)] text-sm">
                  <div className="flex justify-between gap-3 p-3"><dt className="text-[var(--studio-text-muted)]">{t('Site title')}</dt><dd className="font-medium text-[var(--studio-text)]">{title.trim()}</dd></div>
                  <div className="flex justify-between gap-3 p-3"><dt className="text-[var(--studio-text-muted)]">{t('Type')}</dt><dd className="font-medium text-[var(--studio-text)]">{t(category.name)}</dd></div>
                  <div className="flex justify-between gap-3 p-3"><dt className="text-[var(--studio-text-muted)]">{t('Starting point')}</dt><dd className="max-w-[200px] truncate font-semibold text-[var(--studio-text)]">{startLabel}</dd></div>
                  {effectiveMode === 'template' && (
                    <div className="flex justify-between gap-3 p-3"><dt className="text-[var(--studio-text-muted)]">{t('Content language')}</dt><dd className="font-semibold text-[var(--studio-text)]">{contentLanguage === 'tr' ? 'Türkçe' : 'English'}</dd></div>
                  )}
                </dl>
                {!isGuest && (
                  <label className="flex items-start gap-2 rounded-[var(--studio-radius-lg)] border border-[var(--studio-border)] p-3 text-sm text-[var(--studio-text)]">
                    <input type="checkbox" checked={publishNow} onChange={(event) => setPublishNow(event.target.checked)} className="mt-0.5" />
                    <span><strong className="block">{t('Publish immediately')}</strong><span className="text-xs text-[var(--studio-text-muted)]">{t('Leave this off to review the site in the editor first.')}</span></span>
                  </label>
                )}
              </div>
              {effectiveMode === 'blank' || emptyImport ? (
                <div className="flex items-center justify-center rounded-[var(--studio-radius-lg)] border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-panel-muted)] p-6 text-center text-sm text-[var(--studio-text-faint)]">
                  {emptyImport
                    ? t('Empty HTML page: you will upload, paste or write its code in the editor.')
                    : t('Empty canvas: you will design this page from scratch in the editor.')}
                </div>
              ) : (
                <div className="overflow-hidden rounded-[var(--studio-radius-lg)] border border-[var(--studio-border)] bg-[var(--studio-control)]">
                  <iframe
                    title={t('Selected template preview')}
                    srcDoc={effectiveMode === 'template' ? localizedPreview : importHtml}
                    sandbox=""
                    className="h-[420px] w-full border-0 bg-[var(--studio-panel-raised)]"
                  />
                </div>
              )}
            </div>
          )}
          {error && <p role="alert" className="studio-status-danger mt-4 rounded-lg border px-3 py-2 text-sm">{error}</p>}
        </div>

        <footer className="studio-create-footer flex items-center gap-2.5 sm:justify-between sm:gap-3 border-t border-[var(--studio-border)] px-[19px] pt-3.5 sm:px-6">
          <button type="button" onClick={step === 0 ? close : () => changeStep(step - 1)} disabled={creating} className={`studio-btn min-h-11 flex-1 px-3 sm:min-h-10 sm:flex-none sm:px-4 ${step === 0 ? 'studio-btn-secondary sm:border-transparent sm:bg-transparent' : 'studio-btn-secondary'}`}>{step === 0 ? t('Cancel') : t('Back')}</button>
          {step < 2 ? (
            <button
              type="button"
              onClick={() => changeStep(step + 1)}
              disabled={(step === 0 && !title.trim()) || (step === 1 && !canLeaveStartStep)}
              className="studio-btn studio-btn-primary min-h-11 flex-[1.45] px-3 sm:min-h-10 sm:flex-none sm:px-5"
            >
              {t('Next →')}
            </button>
          ) : (
            <button type="button" onClick={create} disabled={creating || !canLeaveStartStep} className="studio-btn studio-btn-primary min-h-11 flex-[1.45] px-3 sm:min-h-10 sm:flex-none sm:px-5">{creating ? t('Creating…') : t('Create and open editor')}</button>
          )}
        </footer>
      </section>
    </div>
  )
}
