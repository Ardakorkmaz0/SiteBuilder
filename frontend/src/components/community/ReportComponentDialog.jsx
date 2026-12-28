import { reportComponent } from '../../api/community.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import ReportDialog from '../dashboard/ReportDialog.jsx'

// Flagging a shared block.
export default function ReportComponentDialog({ component, origin, onClose }) {
  const { t } = useLanguage()
  return (
    <ReportDialog
      title={t('Report this block')}
      about={component.title}
      thanks={t('Thanks — a moderator will look at it.')}
      origin={origin}
      send={(reason, detail) => reportComponent(component.id, { reason, detail })}
      onClose={onClose}
    />
  )
}
