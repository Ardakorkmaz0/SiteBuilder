import { useId, useState } from 'react'
import { APP_FEATURES } from '../../utils/appFeatures.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import StudioDialog from './StudioDialog.jsx'
import { dialogOrigin } from '../../utils/dialogOrigin.js'
import StudioIcon from './StudioIcon.jsx'

// The starting guide: three ways into the app, read top to bottom. The button
// takes the look of the bar or list it stands in; `iconOnly` drops its text.
export default function AppInfo({ className = 'st-navitem', iconSize = 18, iconOnly = false }) {
  const { t } = useLanguage()
  const [origin, setOrigin] = useState(null)
  const id = useId()
  return (
    <>
      <button
        type="button"
        onClick={(event) => setOrigin(dialogOrigin(event.currentTarget))}
        aria-haspopup="dialog"
        aria-expanded={!!origin}
        aria-controls={origin ? id : undefined}
        aria-label={t('Quick guide')}
        title={t('Quick guide')}
        className={className}
      >
        <StudioIcon name="info" size={iconSize} />
        {!iconOnly && <span>{t('Quick guide')}</span>}
      </button>
      {origin && (
        <StudioDialog id={id} title={t('Your website starts here')} origin={origin} onClose={() => setOrigin(null)}>
          {(requestClose) => (
            <>
              <p className="st-guide-lead">{t('Start fresh, bring an HTML page, or open a project on your computer.')}</p>
              <ol className="st-guide-list">
                {APP_FEATURES.map((feature, index) => (
                  <li key={feature.id} className="st-guide-item">
                    <span className="st-guide-num" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                    <div>
                      <div className="st-guide-tag">{t(feature.tag)}</div>
                      <h3>{t(feature.title)}</h3>
                      <p>{t(feature.summary)}</p>
                      <ul className="st-guide-points">
                        {feature.points.map((point) => <li key={point}>{t(point)}</li>)}
                      </ul>
                      {feature.caveat && <div className="st-guide-caveat">{t(feature.caveat)}</div>}
                    </div>
                  </li>
                ))}
              </ol>
              <div className="st-formend">
                <small>{t('Use New site or Open local project on the home page to get started.')}</small>
                <button type="button" className="st-btn st-primary" onClick={requestClose}>{t('Got it')}</button>
              </div>
            </>
          )}
        </StudioDialog>
      )}
    </>
  )
}
