import { useId } from 'react'
import { createPortal } from 'react-dom'
import { useLanguage } from '../../i18n/useLanguage.js'
import { useDialogMotion } from '../../ui/useDialogMotion.js'
import '../../ui/studio.css'
import StudioIcon from './StudioIcon.jsx'

// The dashboard's one dialog: a centred panel on a desktop, a sheet from the
// bottom on a phone (ui/studio.css). Mount it to open it. `children` may be a
// function; it gets `requestClose`, which plays the closing motion first.
export default function StudioDialog({
  title, kind = '', id, origin = null, disabled = false, label, onClose, children,
}) {
  const { t } = useLanguage()
  const titleId = useId()
  const { dialogRef, backdropRef, requestClose, onKeyDown } = useDialogMotion({
    open: true, origin, disabled, onClose,
  })
  return createPortal(
    <div
      ref={backdropRef}
      className="st st-backdrop"
      onKeyDown={onKeyDown}
      onPointerDown={(event) => { if (event.target === event.currentTarget) requestClose() }}
    >
      <section
        ref={dialogRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={label ? undefined : titleId}
        tabIndex={-1}
        className={`st-dialog ${kind ? `st-${kind}` : ''}`}
      >
        <div className="st-pophead">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="st-iconbtn" aria-label={t('Close')} title={t('Close')} onClick={requestClose}>
            <StudioIcon name="x" />
          </button>
        </div>
        {typeof children === 'function' ? children(requestClose) : children}
      </section>
    </div>,
    document.body,
  )
}
