// The two moderation queues: reported sites and reported community blocks.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  listReports,
  resolveReport,
  moderateSite,
  listComponentReports,
  resolveComponentReport,
  moderateComponent,
} from '../../api/admin.js'
import { sharedBlockHtml } from '../../utils/componentExport.js'
import { STATIC_HTML_SANDBOX } from '../../utils/htmlRuntime.js'
import { apiError } from '../../utils/errors.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import { Chip, Empty, ErrorBox, FilterChips, Loading, Pager, SectionHeading } from './adminUi.jsx'
import { useAdminData } from './adminData.js'

// DRF may return a paginated envelope ({count, results, next}) or, if pagination
// is ever turned off, a bare array — tolerate both.
function readPage(d) {
  if (Array.isArray(d)) return { rows: d, count: d.length }
  return { rows: d.results || [], count: d.count ?? (d.results || []).length }
}

function useReportQueue(loader, statusFilter) {
  const [page, setPage] = useState(1)
  const key = JSON.stringify([statusFilter, page])
  const { data, error, loading, reload } = useAdminData(() => loader(statusFilter, page).then(readPage), key)
  // A takedown resolves every open report for the same artefact. Reload from
  // the first page so even a now-empty final page stays within the new count.
  const refresh = () => { setPage(1); reload() }
  return { rows: data?.rows || [], count: data?.count || 0, error, loading, page, setPage, refresh }
}

// ---------------------------------------------------------------------------
// Reports tab
// ---------------------------------------------------------------------------
const REPORT_FILTERS = [['open', 'Open'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed'], ['all', 'All']]

export function ReportsTab() {
  const { t, language } = useLanguage()
  const [statusFilter, setStatusFilter] = useState('open')
  const { rows, count, error: loadError, loading, page, setPage, refresh } = useReportQueue(listReports, statusFilter)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(0)

  async function onResolve(report, action) {
    setBusy(report.id)
    setError('')
    try {
      await resolveReport(report.id, action)
      refresh()
    } catch (e) {
      setError(apiError(e))
    } finally {
      setBusy(0)
    }
  }

  async function onTakedown(report) {
    if (!window.confirm(t('Unpublish "{title}"? This resolves the report.', { title: report.site_title }))) return
    setBusy(report.id)
    setError('')
    try {
      await moderateSite(report.site, 'unpublish')
      refresh()
    } catch (e) {
      setError(apiError(e))
    } finally {
      setBusy(0)
    }
  }

  return (
    <>
      <div className="mb-5">
        <FilterChips label={t('Report status')} options={REPORT_FILTERS} value={statusFilter} onChange={(id) => { setError(''); setStatusFilter(id); setPage(1) }} />
      </div>

      {error && <div className="mb-4"><ErrorBox message={error} /></div>}

      {loading ? (
        <Loading />
      ) : loadError ? <ErrorBox message={loadError} onRetry={refresh} /> : rows.length === 0 ? (
        <Empty title={statusFilter === 'all' ? t('No reports') : t('No {status} reports', { status: t(statusFilter) })}>{t('The moderation queue is clear.')}</Empty>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => (
            <div key={r.id} className="st-panel-card p-5">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone="danger">{t(r.reason_label || r.reason)}</Chip>
                    <span id={`site-report-${r.id}`} className="font-semibold text-[var(--studio-text)]">{r.site_title}</span>
                    <span className="text-xs text-[var(--studio-text-faint)]">{t('by')} @{r.site_owner}</span>
                    {!r.site_published && (
                      <Chip>{t('Not public')}</Chip>
                    )}
                  </div>
                  {r.detail && <p className="mt-2 text-sm text-[var(--studio-text)]">“{r.detail}”</p>}
                  <div className="mt-1 text-xs text-[var(--studio-text-faint)]">
                    {t('reported by')} @{r.reporter_username} · {new Date(r.created_at).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')}
                    {r.status !== 'open' && <span> · <span className="font-semibold capitalize">{t(r.status)}</span></span>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/site/${r.site_slug}`} aria-describedby={`site-report-${r.id}`} className="studio-btn studio-btn-secondary">
                    {t('View')}
                  </Link>
                  {r.status === 'open' && (
                    <>
                      {r.site_published && (
                        <button
                          onClick={() => onTakedown(r)}
                          disabled={busy === r.id}
                          aria-describedby={`site-report-${r.id}`}
                          className="studio-btn st-admin-danger"
                        >
                          {t('Unpublish site')}
                        </button>
                      )}
                      <button
                        onClick={() => onResolve(r, 'resolve')}
                        disabled={busy === r.id}
                          aria-describedby={`site-report-${r.id}`}
                        className="studio-btn studio-btn-primary"
                      >
                        {t('Resolve')}
                      </button>
                      <button
                        onClick={() => onResolve(r, 'dismiss')}
                        disabled={busy === r.id}
                          aria-describedby={`site-report-${r.id}`}
                        className="studio-btn studio-btn-secondary"
                      >
                        {t('Dismiss')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {!loading && !loadError && count > 0 && <Pager page={page} count={count} pageSize={50} onPage={setPage} />}
    </>
  )
}

// ---------------------------------------------------------------------------
// Community blocks tab
// ---------------------------------------------------------------------------

// A flagged block, shown as the block. Judging a shared component from its
// title is guesswork, and the decision here can reach other people's pages —
// so the moderator looks at the artefact, rendered the way the library renders
// it: no scripts, no same-origin.
function FlaggedBlock({ report }) {
  const source = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:12px;background:white;color:black;font-family:system-ui}</style></head><body>${
    sharedBlockHtml({ html: report.component_html, css: report.component_css })
  }</body></html>`
  return (
    <iframe
      title={report.component_title}
      srcDoc={source}
      sandbox={STATIC_HTML_SANDBOX}
      loading="lazy"
      className="h-40 w-full max-w-xs rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel-raised)]"
    />
  )
}

export function ComponentReportsTab() {
  const { t, language } = useLanguage()
  const [statusFilter, setStatusFilter] = useState('open')
  const { rows, count, error: loadError, loading, page, setPage, refresh } = useReportQueue(listComponentReports, statusFilter)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(0)

  async function onResolve(report, action) {
    setBusy(report.id)
    setError('')
    try {
      await resolveComponentReport(report.id, action)
      refresh()
    } catch (e) {
      setError(apiError(e))
    } finally {
      setBusy(0)
    }
  }

  async function onModerate(report, action) {
    // Two different things "take it down" can mean, and the confirmation says
    // which one this is — purge edits pages that belong to other people.
    const message = action === 'purge'
      ? t('Delete “{title}” from the {count} site(s) that took it? This cannot be undone.', {
        title: report.component_title, count: report.component_use_count,
      })
      : t('Remove “{title}” from the library? Copies already taken stay where they are.', {
        title: report.component_title,
      })
    if (!window.confirm(message)) return
    setBusy(report.id)
    setError('')
    try {
      await moderateComponent(report.component, action)
      refresh()
    } catch (e) {
      setError(apiError(e))
    } finally {
      setBusy(0)
    }
  }

  return (
    <>
      <div className="mb-5">
        <FilterChips label={t('Report status')} options={REPORT_FILTERS} value={statusFilter} onChange={(id) => { setError(''); setStatusFilter(id); setPage(1) }} />
      </div>

      {error && <div className="mb-4"><ErrorBox message={error} /></div>}

      {loading ? (
        <Loading />
      ) : loadError ? <ErrorBox message={loadError} onRetry={refresh} /> : rows.length === 0 ? (
        <Empty title={t('No flagged blocks')}>{t('The moderation queue is clear.')}</Empty>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => (
            <div key={r.id} className="st-panel-card p-5">
              <div className="flex flex-wrap items-start gap-4">
                <FlaggedBlock report={r} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone="danger">{t(r.reason_label || r.reason)}</Chip>
                    <span id={`block-report-${r.id}`} className="font-semibold text-[var(--studio-text)]">{r.component_title}</span>
                    <span className="text-xs text-[var(--studio-text-faint)]">{t('by')} @{r.component_author}</span>
                    {r.component_status !== 'published' && (
                      <Chip>{t(r.component_status)}</Chip>
                    )}
                  </div>
                  {r.detail && <p className="mt-2 text-sm text-[var(--studio-text)]">“{r.detail}”</p>}
                  <div className="mt-1 text-xs text-[var(--studio-text-faint)]">
                    {t('reported by')} @{r.reporter_username} · {new Date(r.created_at).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')}
                    {' · '}
                    {/* How far it already travelled — the number that decides
                        whether a purge is proportionate. */}
                    {t('{count} uses', { count: r.component_use_count })}
                  </div>
                </div>
                {r.status === 'open' && (
                  <div className="flex flex-wrap items-center gap-2">
                    {r.component_status === 'published' && (
                      <button
                        onClick={() => onModerate(r, 'remove')}
                        disabled={busy === r.id}
                      aria-describedby={`block-report-${r.id}`}
                        className="studio-btn st-admin-danger"
                      >
                        {t('Unlist block')}
                      </button>
                    )}
                    <button
                      onClick={() => onModerate(r, 'purge')}
                      disabled={busy === r.id}
                      aria-describedby={`block-report-${r.id}`}
                      className="studio-btn st-admin-danger"
                    >
                      {t('Delete everywhere')}
                    </button>
                    <button
                      onClick={() => onResolve(r, 'dismiss')}
                      disabled={busy === r.id}
                      aria-describedby={`block-report-${r.id}`}
                      className="studio-btn studio-btn-secondary"
                    >
                      {t('Dismiss')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {!loading && !loadError && count > 0 && <Pager page={page} count={count} pageSize={50} onPage={setPage} />}
    </>
  )
}


export default function AdminModeration({ queue, onQueue }) {
  const { t } = useLanguage()
  return (
    <>
      <SectionHeading title={t('Moderation')} description={t('Reports people filed about sites and community blocks.')} />
      <div className="st-admin-tabs" role="tablist" aria-label={t('Moderation queues')}>
        {[['sites', 'Site reports'], ['blocks', 'Block reports']].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={queue === id}
            onClick={() => onQueue(id)}
            className={queue === id ? 'st-current' : undefined}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {queue === 'blocks' ? <ComponentReportsTab /> : <ReportsTab />}
    </>
  )
}
