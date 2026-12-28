// The admin console. One page, seven sections; where you are lives in the URL
// (?section=, ?id=, ?queue=, ?days=) so a refresh, the back button and a pasted
// link all land in the same place.
import { useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useScrollRestore } from '../utils/useScrollRestore.js'
import { useAuthStore } from '../store/authStore.js'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import StudioIcon from '../components/dashboard/StudioIcon.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import '../ui/admin.css'
import AdminOverview from '../components/admin/AdminOverview.jsx'
import { AccountDetail, AccountList } from '../components/admin/AdminAccounts.jsx'
import { SiteDetail, SiteList } from '../components/admin/AdminSites.jsx'
import AdminModeration from '../components/admin/AdminModeration.jsx'
import AdminBlocks from '../components/admin/AdminBlocks.jsx'
import AdminActivity from '../components/admin/AdminActivity.jsx'
import AdminSystem from '../components/admin/AdminSystem.jsx'

const SECTIONS = [
  ['overview', 'Overview'],
  ['accounts', 'Accounts'],
  ['sites', 'Sites'],
  ['moderation', 'Moderation'],
  ['blocks', 'Community blocks'],
  ['activity', 'Activity log'],
  ['system', 'System'],
]
const RANGES = [7, 30, 90]

export default function AdminPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('Admin'))
  const isSuperuser = useAuthStore((s) => s.user?.is_superuser)
  const [params, setParams] = useSearchParams()
  const section = SECTIONS.some(([id]) => id === params.get('section')) ? params.get('section') : 'overview'
  const id = Number(params.get('id')) || null
  const days = RANGES.includes(Number(params.get('days'))) ? Number(params.get('days')) : 30
  const queue = params.get('queue') === 'blocks' ? 'blocks' : 'sites'
  useScrollRestore(true, `${section}:${id || ''}`)

  // One way to move around the console, so every link inside it (a site in an
  // account, an account in the log) keeps the URL honest.
  const open = useCallback((next, nextId = null, extra = {}) => {
    const values = { section: next, ...(nextId ? { id: String(nextId) } : {}), ...extra }
    setParams(values)
    window.scrollTo({ top: 0 })
  }, [setParams])

  let body
  if (section === 'overview') {
    body = <AdminOverview days={days} onDays={(value) => open('overview', null, value === 30 ? {} : { days: String(value) })} onOpen={open} />
  } else if (section === 'accounts') {
    body = id
      ? <AccountDetail key={id} id={id} onBack={() => open('accounts')} onOpenSite={(siteId) => open('sites', siteId)} />
      : <AccountList onOpen={(userId) => open('accounts', userId)} />
  } else if (section === 'sites') {
    body = id
      ? <SiteDetail key={id} id={id} onBack={() => open('sites')} onOpenAccount={(userId) => open('accounts', userId)} onDeleted={() => open('sites')} />
      : <SiteList onOpen={(siteId) => open('sites', siteId)} />
  } else if (section === 'moderation') {
    body = <AdminModeration queue={queue} onQueue={(value) => open('moderation', null, value === 'blocks' ? { queue: 'blocks' } : {})} />
  } else if (section === 'blocks') {
    body = <AdminBlocks />
  } else if (section === 'activity') {
    body = <AdminActivity onOpen={open} />
  } else {
    body = <AdminSystem />
  }

  return (
    <StudioShell current="admin" id="admin-main">
      <section className="st-manage st-admin" aria-labelledby="admin-heading">
        <div className="st-row st-section-title">
          <h1 id="admin-heading">{t('Admin')}</h1>
          {isSuperuser && (
            <Link to="/admin/settings" className="st-btn st-outline" title={t('Server settings (Google, reCAPTCHA, email)')}>
              <StudioIcon name="settings" size={16} /> {t('Settings')}
            </Link>
          )}
        </div>
        <nav aria-label={t('Admin sections')} className="st-admin-tabs">
          {SECTIONS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-current={section === key ? 'page' : undefined}
              className={section === key ? 'st-current' : undefined}
              onClick={() => open(key)}
            >
              {t(label)}
            </button>
          ))}
        </nav>
        {/* The sections are drawn with utilities: st-plain keeps the element
            rules of ui/studio.css out. */}
        <div className="st-plain">{body}</div>
      </section>
    </StudioShell>
  )
}
