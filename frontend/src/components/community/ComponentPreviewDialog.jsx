// A block, big, at the widths that decide whether you want it.
//
// The grid card is a glance. This is the look you take before putting
// somebody else's markup on your own page: the real artefact at a desktop, a
// tablet and a phone width, so a block that falls apart narrow says so here
// rather than after it is already on your site.
//
// It is the dashboard's preview dialog rather than the editor's
// SpotlightShell: that shell carries a properties rail, which has no place in
// a decision about whether to take something. The widths are shared.

import { useState } from 'react'
import { useLanguage } from '../../i18n/useLanguage.js'
import { sharedBlockHtml } from '../../utils/componentExport.js'
import { STATIC_HTML_SANDBOX } from '../../utils/htmlRuntime.js'
import StudioDialog from '../dashboard/StudioDialog.jsx'
import StudioIcon from '../dashboard/StudioIcon.jsx'
import { SPOTLIGHT_WIDTHS } from '../editor/spotlight.js'

function previewDocument(component) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}body{padding:16px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}</style></head><body>${
    sharedBlockHtml(component)
  }</body></html>`
}

export default function ComponentPreviewDialog({ component, origin, onClose, onUse, onReport, mine }) {
  const { t } = useLanguage()
  const [width, setWidth] = useState('desktop')

  if (!component) return null

  const previewWidth = SPOTLIGHT_WIDTHS.find(([id]) => id === width)?.[1] || 1100

  return (
    <StudioDialog kind="preview" title={component.title} label={t('Preview block')} origin={origin} onClose={() => onClose?.()}>
      <div className="st-row st-previewbar">
        <div className="st-by">
          <span>{component.author_display_name || component.author_username || t('Unknown')}</span>
          <i aria-hidden="true" />
          <span>{t('{count} uses', { count: component.use_count })}</span>
        </div>
        <span className="st-spacer" />
        <div className="st-scope-switch" role="group" aria-label={t('Preview width')}>
          {SPOTLIGHT_WIDTHS.map(([id, px, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setWidth(id)}
              aria-pressed={width === id}
              title={`${t(label)} · ${px}px`}
              className={width === id ? 'st-on' : undefined}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      {/* The frame is the width being checked — the block reflows inside it
          exactly as it would inside a page that narrow. */}
      <div className="st-block-stage">
        <iframe
          title={t('Preview block')}
          srcDoc={previewDocument(component)}
          sandbox={STATIC_HTML_SANDBOX}
          style={{ width: previewWidth }}
        />
      </div>
      <p className="st-block-note">
        {t('Rendered at {width}px with the styles that travel with it.', { width: previewWidth })}
        {' '}
        {t('A copy is added below whatever is already on the page. It is yours to edit — later changes by the author do not reach it.')}
      </p>
      <div className="st-previewend">
        <p>{component.description}</p>
        <div className="st-row">
          {!mine && (
            <button type="button" onClick={() => onReport?.(component)} className="st-btn st-outline">
              <StudioIcon name="flag" size={16} />{t('Report this block')}
            </button>
          )}
          <button type="button" onClick={() => onUse?.(component)} className="st-btn st-primary">
            <StudioIcon name="plus" size={17} />{t('Use this')}
          </button>
        </div>
      </div>
    </StudioDialog>
  )
}
