import { useCompactDashboard } from '../../utils/useCompactDashboard.js'
import { useSidebarCollapsed } from '../../utils/sidebarCollapsed.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import '../../ui/studio.css'
import DashboardHeader from './DashboardHeader.jsx'

// The frame every signed-in dashboard page shares: navigation around <main>.
// Dialogs are rendered beside it, not in it: their own styles are Tailwind
// utilities, which the element rules in ui/studio.css would override.
export default function StudioShell({ current, id, showSearch = true, children }) {
  const { t } = useLanguage()
  const compact = useCompactDashboard()
  const collapsed = useSidebarCollapsed() && !compact
  return (
    <div className={collapsed ? 'st st-compact' : 'st'}>
      <a href={`#${id}`} className="st-skip">{t('Skip to content')}</a>
      <div className="st-desk">
        <DashboardHeader current={current} showSearch={showSearch} />
        <main id={id} tabIndex={-1}>{children}</main>
      </div>
    </div>
  )
}
